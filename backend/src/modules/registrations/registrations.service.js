const registrationsRepository = require('./registrations.repository');
const { parsePage, pageResult } = require('../../utils/pagination.util');
const { notify } = require('../../services/notifier.service');
const workshopsService = require('../workshops/workshops.service');
const { serializeParticipant } = require('../workshops/workshops.serializer');
const { notFound, forbidden, conflict, unprocessable, badRequest } = require('../../utils/http.util');
const storage = require('../../services/storage.service');
const { parseForm, validasiJawaban } = require('../../utils/formPendaftaran.util');
const { cancelDeadline } = require('../../utils/format.util');

/**
 * Business Logic Layer untuk modul registrations
 * Aturan: kuota — bila penuh, pendaftaran ditolak (tidak ada waiting list).
 */
/** Batas anggota per pengiriman rombongan */
const MAKS_ANGGOTA = 30;

class RegistrationsService {
  constructor() {
    this.repository = registrationsRepository;
  }

  /** Kegiatan masih menerima pendaftaran? (dipakai pendaftaran pribadi & rombongan) */
  pastikanBisaDaftar(w) {
    if (w.status === 'dibatalkan') throw unprocessable('Kegiatan ini dibatalkan oleh panitia');
    if (w.status === 'selesai') throw unprocessable('Kegiatan sudah selesai');
    // Pendaftaran berakhir paling lambat saat kegiatan dimulai (jam mulai sesi pertama, WIB)
    const { jadwalSesi } = require('../../utils/format.util');
    const [sesi1] = jadwalSesi(w);
    if (w.status === 'berlangsung' || (sesi1 && Date.now() >= Date.parse(`${sesi1.tanggal}T${sesi1.mulai || '00:00'}:00+07:00`))) {
      throw unprocessable('Pendaftaran sudah ditutup karena kegiatan sudah dimulai');
    }
    if (!['dibuka', 'segera-ditutup'].includes(w.status_pendaftaran)) {
      throw unprocessable(w.status_pendaftaran === 'belum-dibuka' ? 'Pendaftaran belum dibuka' : 'Pendaftaran sudah ditutup');
    }
  }

  /**
   * Inti pendaftaran satu peserta (cek kuota, aman dari pendaftaran bersamaan).
   * @returns { id, status, queue_no }
   */
  async daftarkanSatu(userId, w, { groupId = null } = {}) {
    let hasil = null;
    await this.repository.transaction(async (conn) => {
      // Kunci baris kegiatan agar perhitungan kuota aman dari pendaftaran bersamaan
      await conn.query('SELECT id FROM workshops WHERE id = ? FOR UPDATE', [w.id]);
      const existing = await this.repository.findByUserWorkshop(userId, w.id, conn);
      if (existing && existing.status !== 'dibatalkan') throw conflict('Anda sudah terdaftar pada kegiatan ini');

      const active = await this.repository.countActive(w.id, conn);
      const full = w.kuota !== null && active >= w.kuota;
      if (full) throw unprocessable('Kuota kegiatan sudah penuh');

      const data = { status: 'terdaftar', queue_no: null, registered_at: new Date(), cancelled_at: null };
      data.group_id = groupId;
      let id;
      if (existing) {
        await this.repository.update(existing.id, data, conn);
        id = existing.id;
        // Daftar ulang setelah membatalkan: jawaban form lama dihapus (diisi lagi)
        await conn.query('DELETE FROM registration_answers WHERE registration_id = ?', [id]);
      } else {
        id = await this.repository.create({ ...data, workshop_id: w.id, user_id: userId }, conn);
      }
      hasil = { id, ...data };
    }).catch((err) => {
      // Dua permintaan bersamaan dari peserta yang sama → kunci unik (workshop, user)
      if (err.code === 'ER_DUP_ENTRY') throw conflict('Anda sudah terdaftar pada kegiatan ini');
      throw err;
    });
    return hasil;
  }

  /** Simpan jawaban tervalidasi (berkas ke folder privat uploads/pendaftaran) */
  async simpanJawaban(registrationId, validasi) {
    const db = this.repository.db;
    for (const v of validasi) {
      if (v.berkas) {
        const [[lama]] = await db.query('SELECT file_path FROM registration_answers WHERE registration_id = ? AND question_id = ?', [registrationId, v.q.id]);
        const filePath = storage.saveDataUrl(v.berkas.dataUrl, 'pendaftaran');
        await db.query(
          `INSERT INTO registration_answers (registration_id, question_id, label, jawaban, file_path, file_name) VALUES (?, ?, ?, NULL, ?, ?)
           ON DUPLICATE KEY UPDATE label = VALUES(label), jawaban = NULL, file_path = VALUES(file_path), file_name = VALUES(file_name)`,
          [registrationId, v.q.id, v.q.label, filePath, v.berkas.nama]
        );
        if (lama?.file_path) storage.removeFile(lama.file_path);
      } else {
        await db.query(
          `INSERT INTO registration_answers (registration_id, question_id, label, jawaban) VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE label = VALUES(label), jawaban = VALUES(jawaban)`,
          [registrationId, v.q.id, v.q.label, v.nilai]
        );
      }
    }
  }

  async register(user, workshopIdOrSlug, jawaban = {}) {
    const w = await workshopsService.getRow(workshopIdOrSlug, user);
    this.pastikanBisaDaftar(w);
    // Jawaban form pendaftaran divalidasi sebelum kursi dipesan
    const validasi = validasiJawaban(parseForm(w.form_pendaftaran), jawaban);
    const finalStatus = await this.daftarkanSatu(user.id, w);
    await this.simpanJawaban(finalStatus.id, validasi);

    // Konfirmasi ke peserta (lonceng + email)
    await notify({ userId: user.id }, { judul: `Selamat, kamu telah terdaftar di ${w.nama}`, deskripsi: 'Kursi kamu sudah tercatat. Tambahkan ke kalender dari halaman Workshop Saya agar tidak terlewat.', link: `/peserta/workshop/${w.slug}` });

    return workshopsService.detail(w.id, user);
  }

  /** Peserta melengkapi / mengubah jawaban form pendaftaran (mis. anggota rombongan) */
  async ubahJawaban(user, registrationId, jawaban = {}) {
    const reg = await this.repository.findById(registrationId);
    if (!reg) throw notFound('Pendaftaran tidak ditemukan');
    if (reg.user_id !== user.id) throw forbidden('Pendaftaran ini bukan milik Anda');
    if (!['terdaftar'].includes(reg.status)) throw unprocessable('Jawaban tidak dapat diubah lagi');
    const w = await workshopsService.getRow(reg.workshop_id, user);
    if (w.status === 'selesai' || w.status === 'dibatalkan') throw unprocessable('Kegiatan sudah selesai');
    const [ada] = await this.repository.db.query('SELECT question_id FROM registration_answers WHERE registration_id = ? AND file_path IS NOT NULL', [reg.id]);
    const validasi = validasiJawaban(parseForm(w.form_pendaftaran), jawaban, { sudahAda: new Set(ada.map((a) => a.question_id)) });
    await this.simpanJawaban(reg.id, validasi);
    return workshopsService.detail(w.id, user);
  }

  /** Berkas jawaban (KTM/CV): pemilik, Humas, atau mitra penyelenggara */
  async berkasJawaban(user, registrationId, questionId) {
    const reg = await this.repository.findById(registrationId);
    if (!reg) throw notFound('Pendaftaran tidak ditemukan');
    if (user.role === 'peserta' && reg.user_id !== user.id) throw forbidden('Berkas ini bukan milik Anda');
    if (user.role !== 'peserta') await workshopsService.getRow(reg.workshop_id, user); // mitra dibatasi kegiatannya
    const [[a]] = await this.repository.db.query('SELECT file_path, file_name FROM registration_answers WHERE registration_id = ? AND question_id = ?', [reg.id, String(questionId)]);
    if (!a?.file_path) throw notFound('Berkas tidak ditemukan');
    const buffer = storage.readBuffer(a.file_path);
    if (!buffer) throw notFound('Berkas tidak ditemukan');
    const ext = a.file_path.split('.').pop();
    const type = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg' }[ext] || 'application/octet-stream';
    return { buffer, type, nama: a.file_name || `berkas.${ext}` };
  }

  /**
   * Pendaftaran rombongan: ketua (peserta) mendaftarkan anggota lewat email atau NIM akun peserta.
   * Tiap anggota diproses sendiri-sendiri (kuota berurutan); hasil per anggota dilaporkan.
   * Anggota yang belum mengisi pertanyaan wajib diminta melengkapi form dari halaman Workshop Saya.
   */
  async daftarRombongan(user, body = {}) {
    const w = await workshopsService.getRow(body.workshopId, user);
    if (!Number(w.izinkan_rombongan ?? 1)) throw unprocessable('Kegiatan ini tidak menerima pendaftaran rombongan');
    this.pastikanBisaDaftar(w);
    const nama = String(body.namaRombongan || '').trim().slice(0, 120);
    if (!nama) throw badRequest('Nama rombongan wajib diisi (mis. HIMA Sistem Informasi)');
    const kunci = [...new Set((Array.isArray(body.anggota) ? body.anggota : String(body.anggota || '').split(/[\s,;]+/))
      .map((x) => String(typeof x === 'object' ? x.email || x.nim || '' : x).trim().toLowerCase()).filter(Boolean))];
    if (!kunci.length && !body.ikutSertakanSaya) throw badRequest('Masukkan minimal satu email atau NIM anggota');
    if (kunci.length > MAKS_ANGGOTA) throw badRequest(`Maksimal ${MAKS_ANGGOTA} anggota per pengiriman`);

    const db = this.repository.db;
    await db.query(
      'INSERT INTO registration_groups (workshop_id, ketua_user_id, nama) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE nama = VALUES(nama)',
      [w.id, user.id, nama]
    );
    const [[g]] = await db.query('SELECT id FROM registration_groups WHERE workshop_id = ? AND ketua_user_id = ?', [w.id, user.id]);

    const [akun] = kunci.length ? await db.query(
      `SELECT u.id, u.nama, u.email, u.nim, u.status FROM users u JOIN roles r ON r.id = u.role_id
        WHERE r.code = 'peserta' AND (LOWER(u.email) IN (?) OR LOWER(u.nim) IN (?))`, [kunci, kunci]
    ) : [[]];
    const form = parseForm(w.form_pendaftaran);
    const adaWajib = form.some((q) => q.wajib);
    const hasil = [];
    const daftar = [];
    if (body.ikutSertakanSaya) daftar.push({ kunci: user.nim || user.email, u: { id: user.id, nama: user.nama, email: user.email, status: 'Aktif' }, ketua: true });
    for (const k of kunci) {
      const u = akun.find((a) => String(a.email || '').toLowerCase() === k || String(a.nim || '').toLowerCase() === k);
      if (!u) { hasil.push({ kunci: k, status: 'tidak-ditemukan', pesan: 'Belum punya akun peserta — minta dibuatkan akun ke Humas' }); continue; }
      if (u.status !== 'Aktif') { hasil.push({ kunci: k, nama: u.nama, status: 'gagal', pesan: 'Akun tidak aktif' }); continue; }
      if (u.id === user.id) { if (!body.ikutSertakanSaya) daftar.push({ kunci: k, u, ketua: true }); continue; }
      if (!daftar.some((d) => d.u.id === u.id)) daftar.push({ kunci: k, u });
    }
    for (const d of daftar) {
      try {
        const r = await this.daftarkanSatu(d.u.id, w, { groupId: g.id });
        hasil.push({ kunci: d.kunci, nama: d.u.nama, status: r.status });
        if (!d.ketua) {
          await notify({ userId: d.u.id }, {
            judul: `Didaftarkan ke ${w.nama}`,
            deskripsi: `${user.nama} mendaftarkan Anda dalam rombongan "${nama}".${adaWajib ? ' Lengkapi formulir pendaftaran di Workshop Saya.' : ''}`,
            link: `/peserta/workshop/${w.slug}`,
          });
        }
      } catch (err) {
        const sudah = err.statusCode === 409;
        hasil.push({ kunci: d.kunci, nama: d.u.nama, status: sudah ? 'sudah-terdaftar' : 'gagal', pesan: sudah ? 'Sudah terdaftar pada kegiatan ini' : err.message });
      }
    }
    const { audit } = require('../../services/audit.service');
    const jumlah = hasil.filter((h) => h.status === 'terdaftar').length;
    await audit({ action: 'registration.group', entity: 'workshop', entityId: w.id, user, description: `Mendaftarkan rombongan "${nama}" (${jumlah} anggota) ke "${w.nama}"` });
    return { rombongan: await this.rombonganSaya(user, w.id), hasil, perluLengkapiForm: adaWajib };
  }

  /** Rombongan yang dipimpin peserta pada satu kegiatan beserta status anggotanya */
  async rombonganSaya(user, workshopIdOrSlug) {
    const w = typeof workshopIdOrSlug === 'number' ? { id: workshopIdOrSlug } : await workshopsService.getRow(workshopIdOrSlug, user);
    const [[g]] = await this.repository.db.query('SELECT id, nama FROM registration_groups WHERE workshop_id = ? AND ketua_user_id = ?', [w.id, user.id]);
    if (!g) return null;
    const [anggota] = await this.repository.db.query(
      `SELECT r.id, r.user_id, r.status, r.queue_no, u.nama, u.email, u.nim FROM registrations r JOIN users u ON u.id = r.user_id
        WHERE r.group_id = ? ORDER BY r.status = 'dibatalkan', u.nama`, [g.id]
    );
    return {
      id: g.id, nama: g.nama,
      anggota: anggota.map((a) => ({ registrationId: a.id, nama: a.nama, email: a.email, nim: a.nim || '', status: a.status, antrean: a.queue_no || null, ketua: a.user_id === user.id })),
    };
  }

  async cancel(user, registrationId) {
    const reg = await this.repository.findById(registrationId);
    if (!reg) throw notFound('Pendaftaran tidak ditemukan');
    if (user.role === 'peserta' && reg.user_id !== user.id) throw forbidden('Pendaftaran ini bukan milik Anda');
    if (!['terdaftar'].includes(reg.status)) throw unprocessable('Pendaftaran tidak dapat dibatalkan');
    // Kursi terkonfirmasi tidak bisa dibatalkan peserta mulai H-24 jam (link pertemuan online sudah dibagikan)
    if (user.role === 'peserta' && reg.status === 'terdaftar') {
      const batas = cancelDeadline(await workshopsService.getRow(reg.workshop_id, user));
      if (batas && Date.now() >= batas.getTime()) {
        throw unprocessable('Pendaftaran tidak dapat dibatalkan lagi karena kegiatan dimulai kurang dari 24 jam');
      }
    }

    await this.repository.transaction(async (conn) => {
      // Kunci kegiatan dulu, lalu pastikan status belum berubah oleh permintaan lain
      await conn.query('SELECT id FROM workshops WHERE id = ? FOR UPDATE', [reg.workshop_id]);
      const [[current]] = await conn.query('SELECT status FROM registrations WHERE id = ? FOR UPDATE', [reg.id]);
      if (!current || !['terdaftar'].includes(current.status)) throw unprocessable('Pendaftaran tidak dapat dibatalkan');
      await this.repository.update(reg.id, { status: 'dibatalkan', cancelled_at: new Date(), queue_no: null }, conn);
    });
    return workshopsService.detail(reg.workshop_id, user);
  }

  async my(user) {
    return workshopsService.myRegistrations(user.id);
  }

  /** Daftar peserta lintas kegiatan (humas: semua, mitra: kegiatan instansinya) */
  async list(user, query = {}) {
    const { workshopId } = query;
    const partnerId = user.role === 'mitra' ? user.partnerId || -1 : null;
    let wid = null;
    if (workshopId) wid = (await workshopsService.getRow(workshopId, user)).id;
    const { regs, atts } = await this.repository.listAll({ partnerId, workshopId: wid });
    const byReg = {};
    atts.forEach((a) => { (byReg[a.registration_id] = byReg[a.registration_id] || []).push(a); });
    const all = regs.map((r) => serializeParticipant(r, byReg[r.id] || [], r.workshop_nama, r.workshop_jenis));

    // Pagination & filter di server (bila ?page dikirim): hanya satu halaman yang dikirim ke browser
    const paging = parsePage(query, { defaultLimit: 10 });
    if (!paging) return all;
    const active = all.filter((p) => p.registrationStatus !== 'dibatalkan');
    const q = String(query.q || '').toLowerCase();
    const filtered = active.filter((p) =>
      (!q || p.nama.toLowerCase().includes(q) || String(p.kegiatan).toLowerCase().includes(q))
      && (!query.jenis || p.jenisKegiatan === query.jenis)
      && (!query.kegiatan || p.kegiatan === query.kegiatan)
      && (!query.status || p.statusHadir === query.status));
    const result = pageResult(filtered.slice(paging.offset, paging.offset + paging.limit), filtered.length, paging);
    result.facets = { kegiatan: [...new Set(active.map((p) => p.kegiatan))] };
    return result;
  }
}

module.exports = new RegistrationsService();
