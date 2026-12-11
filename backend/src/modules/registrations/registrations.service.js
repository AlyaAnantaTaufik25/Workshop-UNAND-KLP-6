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

class RegistrationsService {
  constructor() {
    this.repository = registrationsRepository;
  }

  /** Kegiatan masih menerima pendaftaran? */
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
  async daftarkanSatu(userId, w) {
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
      data.group_id = null;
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

  /** Peserta melengkapi / mengubah jawaban form pendaftaran  */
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
