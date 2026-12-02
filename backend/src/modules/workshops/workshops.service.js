const workshopsRepository = require('./workshops.repository');
const crypto = require('crypto');
const todayWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const { serializeWorkshop, serializeParticipant, serializeMyRegistration } = require('./workshops.serializer');
const { notFound, forbidden, badRequest, unprocessable } = require('../../utils/http.util');
const { slugify, formatWaktuPresensi, toISODate } = require('../../utils/format.util');
const storage = require('../../services/storage.service');
const registrationsRepository = require('../registrations/registrations.repository');
const { fillSeats, notifyPromoted } = require('../registrations/seats');

const STATUSES = ['draft', 'publik', 'berlangsung', 'selesai', 'dibatalkan'];
const REG_STATUSES = ['belum-dibuka', 'dibuka', 'segera-ditutup', 'ditutup'];
const ATT_STATUSES = ['belum-dibuka', 'dibuka', 'ditutup'];

/** Tanggal (YYYY-MM-DD) tautan rapat mulai dibagikan ke peserta: H-1 sesi pertama */
function meetingAvailableFrom(row) {
  let list = [];
  try { list = row.tanggal_list ? (typeof row.tanggal_list === 'string' ? JSON.parse(row.tanggal_list) : row.tanggal_list) : []; } catch { list = []; }
  const first = Array.isArray(list) && list.length ? list.map(String).sort()[0] : toISODate(row.tanggal_mulai);
  if (!first) return null;
  const d = new Date(`${first}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Tautan rapat online tidak boleh bocor: staf UNAND & mitra pemilik selalu melihatnya,
 * peserta hanya bila terdaftar dan sudah H-1, pengunjung tanpa login tidak pernah.
 * `registration` = myRegistration peserta (format serializeMyRegistration) atau null.
 */
function gateMeeting(workshop, row, user, registration) {
  const from = row.mode === 'online' ? meetingAvailableFrom(row) : null;
  workshop.meetingUrlTersediaMulai = from;
  workshop.meetingAvailableFrom = from;
  if (!row.meeting_url) { workshop.meetingUrl = null; return workshop; }
  if (user && ['humas', 'sekretariat', 'rektor'].includes(user.role)) return workshop;
  if (user && user.role === 'mitra' && row.partner_id === user.partnerId) return workshop;
  const terdaftar = registration && ['registered', 'completed'].includes(registration.status);
  const boleh = user && user.role === 'peserta' && terdaftar && from && todayWIB() >= from;
  if (!boleh) workshop.meetingUrl = null;
  return workshop;
}

/**
 * Business Logic Layer untuk modul workshops
 */
class WorkshopsService {
  constructor() {
    this.repository = workshopsRepository;
  }

  /** Batasan data per role */
  scopeFor(user) {
    if (!user) return { publicOnly: true };
    if (user.role === 'mitra') return { partnerId: user.partnerId || -1 };
    if (user.role === 'peserta') return { publicOnly: true };
    return {};
  }

  async list(user, query = {}) {
    const rows = await this.repository.findAll({ ...this.scopeFor(user), status: query.status, search: query.search });
    const items = rows.map(serializeWorkshop);
    let bySlug = {};
    if (user && user.role === 'peserta') {
      const mine = await this.myRegistrations(user.id);
      bySlug = Object.fromEntries(mine.map((r) => [r.workshopId, r]));
      items.forEach((w) => { w.myRegistration = bySlug[w.slug] || null; });
    }
    items.forEach((w, i) => gateMeeting(w, rows[i], user, bySlug[w.slug] || null));
    return items;
  }

  async getRow(idOrSlug, user) {
    const row = await this.repository.findOne(idOrSlug);
    if (!row) throw notFound('Kegiatan tidak ditemukan');
    const scope = this.scopeFor(user);
    if (scope.partnerId && row.partner_id !== scope.partnerId) throw forbidden('Kegiatan ini bukan milik instansi Anda');
    if (scope.publicOnly && row.status === 'draft') throw notFound('Kegiatan tidak ditemukan');
    return row;
  }

  /** Detail kegiatan + daftar peserta, presensi harian, dan rekap */
  async detail(idOrSlug, user) {
    const row = await this.getRow(idOrSlug, user);
    const workshop = serializeWorkshop(row);
    if (user && user.role === 'peserta') {
      const mine = await this.myRegistrations(user.id);
      workshop.myRegistration = mine.find((r) => r.workshopId === row.slug) || null;
      return gateMeeting(workshop, row, user, workshop.myRegistration);
    }
    gateMeeting(workshop, row, user, null);
    if (!user) return workshop;

    if (['humas', 'mitra'].includes(user.role)) {
      const [[tok]] = await this.repository.db.query('SELECT token, expires_at FROM attendance_tokens WHERE workshop_id = ? AND expires_at > NOW() ORDER BY expires_at DESC LIMIT 1', [row.id]);
      workshop.kodePresensiAktif = tok ? { token: tok.token, expiresAt: new Date(String(tok.expires_at).replace(' ', 'T') + '+07:00').toISOString() } : null;
    }
    const { regs, atts } = await this.repository.participants(row.id);
    const attsByReg = {};
    atts.forEach((a) => { (attsByReg[a.registration_id] = attsByReg[a.registration_id] || []).push(a); });
    const peserta = regs.map((r) => serializeParticipant(r, attsByReg[r.id] || [], row.nama, row.jenis));

    // Presensi: satu baris per peserta terdaftar per hari kegiatan
    const presensi = [];
    regs.filter((r) => ['terdaftar', 'selesai'].includes(r.status)).forEach((r) => {
      const list = attsByReg[r.id] || [];
      if (!list.length) {
        presensi.push({ id: `r${r.id}`, registrationId: r.id, attendanceId: null, nama: r.nama, namaPeserta: r.nama, kegiatan: row.nama, kegiatanId: row.id, tanggal: null, waktu: null, waktuPresensi: null, status: 'belum-hadir', statusKehadiran: 'belum-hadir' });
      }
      list.forEach((a) => {
        const st = { hadir: 'hadir-valid', pending: 'menunggu-verifikasi', ditolak: 'ditolak', 'tidak-hadir': 'tidak-hadir' }[a.status];
        const waktu = a.status === 'tidak-hadir' ? null : formatWaktuPresensi(a.submitted_at);
        presensi.push({ id: a.id, registrationId: r.id, attendanceId: a.id, nama: r.nama, namaPeserta: r.nama, kegiatan: row.nama, kegiatanId: row.id, tanggal: toISODate(a.tanggal), waktu, waktuPresensi: waktu, status: st, statusKehadiran: st, metode: a.method, fileName: a.file_name, alasanTolak: a.alasan_tolak });
      });
    });

    workshop.peserta = peserta;
    workshop.presensi = presensi;
    workshop.rekap = {
      totalPendaftar: workshop.pendaftar,
      pesertaHadir: workshop.hadir,
      belumAbsen: workshop.belumAbsen,
      menungguVerifikasi: workshop.menungguVerifikasi,
      ditolak: workshop.ditolak,
      waitingList: workshop.waitingCount,
      persentaseHadir: workshop.pendaftar ? Math.round((workshop.hadir / workshop.pendaftar) * 100) : 0,
    };
    return workshop;
  }

  async myRegistrations(userId) {
    const { regs, atts } = await this.repository.registrationsOfUser(userId);
    const byReg = {};
    atts.forEach((a) => { (byReg[a.registration_id] = byReg[a.registration_id] || []).push(a); });
    return regs.map((r) => serializeMyRegistration(r, byReg[r.id] || []));
  }

  /** Ubah body form (TambahKegiatanModal) menjadi kolom tabel */
  async toColumns(body, existing = null) {
    const data = {};
    const nama = body.nama ?? body.judul ?? body.title;
    if (nama !== undefined) data.nama = String(nama).trim();
    const map = {
      jenis: 'jenis', tema: 'tema', deskripsi: 'deskripsi', manfaat: 'manfaat', targetPeserta: 'target_peserta',
      ringkasan: 'ringkasan', pemateriPeran: 'pemateri_peran', meetingUrl: 'meeting_url', imageUrl: 'image_url',
      tanggalMulai: 'tanggal_mulai', tanggalSelesai: 'tanggal_selesai', waktuMulai: 'waktu_mulai', waktuSelesai: 'waktu_selesai',
      pembukaan: 'pembukaan', penutupan: 'penutupan',
    };
    for (const [key, col] of Object.entries(map)) {
      if (body[key] !== undefined) data[col] = body[key] === '' ? null : body[key];
    }
    // Beberapa pemateri dipisahkan dengan titik koma (;) karena gelar memakai koma
    if (body.pemateri !== undefined) data.pemateri = String(body.pemateri).trim() || null;
    if (body.jenisPelaksanaan !== undefined || body.mode !== undefined) {
      data.mode = String(body.mode || body.jenisPelaksanaan).toLowerCase() === 'online' ? 'online' : 'offline';
    }
    if (body.poster !== undefined) {
      data.poster = typeof body.poster === 'string' && body.poster.startsWith('data:') ? storage.saveDataUrl(body.poster, 'posters') : null;
    }
    if (body.kuotaJenis !== undefined || body.kuota !== undefined) {
      // kuotaJenis: 'Terbatas' | 'Tanpa Batas'
      const unlimited = body.kuotaJenis !== undefined && body.kuotaJenis !== 'Terbatas';
      data.kuota = unlimited || body.kuota === null || body.kuota === '' ? null : Math.max(1, parseInt(body.kuota, 10) || 0);
    }
    if (body.waitingListEnabled !== undefined) data.waiting_list = body.waitingListEnabled ? 1 : 0;
    if (body.status !== undefined) {
      if (!STATUSES.includes(body.status)) throw badRequest(`Status tidak valid. Pilihan: ${STATUSES.join(', ')}`);
      data.status = body.status;
    }
    if (body.statusPendaftaran !== undefined) {
      if (!REG_STATUSES.includes(body.statusPendaftaran)) throw badRequest('Status pendaftaran tidak valid');
      data.status_pendaftaran = body.statusPendaftaran;
    }
    if (body.statusPresensi !== undefined) {
      if (!ATT_STATUSES.includes(body.statusPresensi)) throw badRequest('Status presensi tidak valid');
      data.status_presensi = body.statusPresensi;
    }

    // Penyelenggara -> mitra
    if (body.penyelenggara !== undefined || body.partnerId !== undefined) {
      const partner = body.partnerId ? { id: body.partnerId } : await this.repository.findPartnerByName(body.penyelenggara);
      data.partner_id = partner ? partner.id : null;
      data.penyelenggara = body.penyelenggara || 'Universitas Andalas';
    }

    // Lokasi
    const mode = data.mode || (existing && existing.mode);
    if (mode === 'online') {
      data.location_id = null;
      if (body.tempat !== undefined || !existing) data.tempat = body.tempat || 'Online (Zoom Meeting)';
    } else if (body.locationId !== undefined) {
      data.location_id = body.locationId || null;
    } else if (body.gedung !== undefined) {
      const loc = body.gedung ? await this.repository.findLocation(body.gedung, body.ruangan) : null;
      data.location_id = loc ? loc.id : null;
      data.tempat = loc ? null : [body.gedung, body.ruangan].filter(Boolean).join(' · ') || null;
    }

    // Jadwal tidak berurutan: daftar tanggal (mis. 3, 5, 10 Juni) → mulai/selesai = tanggal pertama/terakhir
    if (body.jadwalMode === 'rentang' || (Array.isArray(body.tanggalList) && body.tanggalList.length < 2)) data.tanggal_list = null;
    if (Array.isArray(body.tanggalList) && body.tanggalList.length >= 2 && body.jadwalMode !== 'rentang') {
      const list = [...new Set(body.tanggalList.map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
      if (list.length) {
        data.tanggal_list = JSON.stringify(list);
        data.tanggal_mulai = list[0];
        data.tanggal_selesai = list[list.length - 1];
      }
    }
    if (data.tanggal_mulai && !data.tanggal_selesai && !existing) data.tanggal_selesai = data.tanggal_mulai;
    if (data.tanggal_mulai && data.tanggal_selesai && data.tanggal_selesai < data.tanggal_mulai) throw badRequest('Tanggal selesai tidak boleh sebelum tanggal mulai');
    if (body.meetingUrl !== undefined && body.meetingUrl && !/^https?:\/\//i.test(String(body.meetingUrl).trim())) throw badRequest('Link pertemuan harus diawali http:// atau https://');
    return data;
  }

  async create(body, user) {
    const data = await this.toColumns(body);
    if (!data.nama) throw badRequest('Judul kegiatan wajib diisi');
    if (!data.tanggal_mulai) throw badRequest('Tanggal mulai wajib diisi');
    if (String(data.tanggal_mulai) < todayWIB()) throw badRequest('Tanggal mulai kegiatan tidak boleh tanggal yang sudah lewat');
    let slug = slugify(data.nama);
    let i = 2;
    while (await this.repository.slugExists(slug)) slug = `${slugify(data.nama)}-${i++}`;
    data.slug = slug;
    data.status = data.status || 'publik';
    data.created_by = user.id;
    if (!data.penyelenggara) data.penyelenggara = 'Universitas Andalas';
    const id = await this.repository.create(data);
    return this.detail(id, user);
  }

  async update(id, body, user) {
    const row = await this.getRow(id, user);
    const data = await this.toColumns(body, row);
    if (data.nama === '') throw badRequest('Judul kegiatan wajib diisi');
    await this.repository.update(row.id, data);
    if (data.status === 'selesai') {
      await this.repository.completeRegistrations(row.id);
      // Permintaan tanda tangan sertifikat otomatis (require lambat: hindari dependensi melingkar)
      await require('../certificates/certificates.service').ensureSubmission(row.id);
    }
    if (data.status_presensi === 'dibuka' && row.status_presensi !== 'dibuka') await this.ensureAttendanceCode(row.id, user);
    // Kuota dinaikkan / dibuat tak terbatas → isi kursi baru dari waiting list
    const finalStatus = data.status || row.status;
    if (data.kuota !== undefined && !['selesai', 'dibatalkan'].includes(finalStatus)) {
      const seats = await registrationsRepository.transaction((conn) => fillSeats(row.id, conn));
      await notifyPromoted(seats);
    }
    return this.detail(row.id, user);
  }

  /**
   * Otomatis: kegiatan publik/berlangsung yang tanggal pelaksanaan terakhirnya sudah lewat (WIB)
   * ditandai SELESAI — sama seperti Humas menandai selesai: presensi ditutup, pendaftaran
   * peserta menjadi selesai, dan permintaan tanda tangan sertifikat dibuat otomatis.
   */
  async autoCompleteFinished() {
    const [rows] = await this.repository.db.query(
      "SELECT id, nama FROM workshops WHERE status IN ('publik', 'berlangsung') AND tanggal_selesai < ?",
      [todayWIB()]
    );
    for (const r of rows) {
      await this.repository.update(r.id, { status: 'selesai', status_presensi: 'ditutup' });
      await this.repository.completeRegistrations(r.id);
      await require('../certificates/certificates.service').ensureSubmission(r.id);
    }
    if (rows.length) {
      const { audit } = require('../../services/audit.service');
      const daftar = rows.map((r) => r.nama).join(', ').slice(0, 400);
      await audit({ action: 'workshop.auto_complete', entity: 'workshop', description: `${rows.length} kegiatan otomatis ditandai selesai karena tanggal pelaksanaan sudah lewat: ${daftar}` });
      require('../../services/realtime.service').broadcast('change', { resource: 'workshops', method: 'AUTO', by: null, at: Date.now() });
    }
    return rows.length;
  }

  /** Kode presensi aktif (dibuat otomatis saat absensi dibuka; berlaku 3 jam) */
  async ensureAttendanceCode(workshopId, user) {
    const [[active]] = await this.repository.db.query('SELECT id FROM attendance_tokens WHERE workshop_id = ? AND expires_at > NOW() LIMIT 1', [workshopId]);
    if (active) return;
    const token = crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
    await this.repository.db.query('INSERT INTO attendance_tokens SET ?', [{ workshop_id: workshopId, token, expires_at: new Date(Date.now() + 180 * 60000), created_by: user ? user.id : null }]);
  }

  /** Humas atau Mitra penyelenggara mengubah link pertemuan online (Zoom/Meet) */
  async updateMeetingLink(id, meetingUrl, user) {
    const row = await this.getRow(id, user);
    if (row.mode !== 'online') throw unprocessable('Link pertemuan hanya untuk kegiatan online');
    const url = String(meetingUrl || '').trim();
    if (url && !/^https?:\/\//i.test(url)) throw badRequest('Link pertemuan harus diawali http:// atau https://');
    await this.repository.update(row.id, { meeting_url: url || null });
    return this.detail(row.id, user);
  }

  async remove(id, user) {
    const row = await this.getRow(id, user);
    await this.repository.remove(row.id);
  }
}

module.exports = new WorkshopsService();
