const workshopsRepository = require('./workshops.repository');
const crypto = require('crypto');
const todayWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const { serializeWorkshop, serializeParticipant, serializeMyRegistration } = require('./workshops.serializer');
const { notFound, forbidden, badRequest, unprocessable } = require('../../utils/http.util');
const { slugify, formatWaktuPresensi, toISODate } = require('../../utils/format.util');
const storage = require('../../services/storage.service');
const registrationsRepository = require('../registrations/registrations.repository');
const { fillSeats, notifyPromoted } = require('../registrations/seats');
const { partnersOf, isPartnerOf, partnerSlot, STATUS_BELUM_PUBLIK } = require('../../utils/partner.util');
const { kodeAktif } = require('../../utils/qrRotasi.util');

const STATUSES = ['draft', 'diajukan', 'publik', 'berlangsung', 'selesai', 'dibatalkan', 'ditolak'];

// Kegiatan bermitra: field yang boleh diubah mitra setelah kegiatan dipublikasikan (operasional harian).
// Absensi (statusPresensi) dibuka & ditutup oleh Humas; mitra melihat statusnya & dapat mencatat hadir manual.
const KUNCI_OPERASIONAL = ['statusPendaftaran', 'statusPresensi', 'meetingUrl', 'status'];
// Penyelenggara kegiatan hanya diatur Humas
const KUNCI_MITRA = ['penyelenggara', 'penyelenggara2', 'partnerId', 'partner2Id', 'sumber'];
// Isi body yang benar-benar dikirim (abaikan undefined)
const kunciTerisi = (body) => Object.keys(body || {}).filter((k) => body[k] !== undefined);
const REG_STATUSES = ['belum-dibuka', 'dibuka', 'segera-ditutup', 'ditutup'];
const ATT_STATUSES = ['belum-dibuka', 'dibuka', 'ditutup'];

/** Akhir jadwal pelaksanaan (jam selesai sesi terakhir, WIB) atau null */
function akhirJadwal(row) {
  const { workshopDays, hhmm } = require('../../utils/format.util');
  const days = workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list);
  if (!days.length) return null;
  return new Date(`${days[days.length - 1]}T${hhmm(row.waktu_selesai) || '23:59'}:00+07:00`);
}

/**
 * Status pendaftaran menurut periode pendaftaran (WIB). null = tidak ditentukan otomatis
 * (periode belum diisi / kegiatan belum dipublikasikan).
 *  - sebelum tanggal pembukaan        → belum-dibuka
 *  - dalam periode                    → dibuka (≤ 2 hari menjelang penutupan: segera-ditutup)
 *  - lewat tanggal penutupan / kegiatan sudah dimulai → ditutup
 */
function targetStatusPendaftaran(row, now = new Date()) {
  if (['selesai', 'dibatalkan', 'berlangsung'].includes(row.status)) return 'ditutup';
  if (row.status !== 'publik') return null;
  const { workshopDays, hhmm } = require('../../utils/format.util');
  const days = workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list);
  if (days.length && now >= new Date(`${days[0]}T${hhmm(row.waktu_mulai) || '00:00'}:00+07:00`)) return 'ditutup';
  const buka = row.pembukaan ? toISODate(row.pembukaan) : null;
  const tutup = row.penutupan ? toISODate(row.penutupan) : null;
  if (!buka && !tutup) return null;
  const hari = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  if (buka && hari < buka) return 'belum-dibuka';
  if (tutup && hari > tutup) return 'ditutup';
  if (tutup && (Date.parse(`${tutup}T00:00:00Z`) - Date.parse(`${hari}T00:00:00Z`)) / 86400000 <= 2) return 'segera-ditutup';
  return 'dibuka';
}

/** Label kolom untuk riwayat perubahan kegiatan */
const LABEL_KOLOM = {
  nama: 'Judul', jenis: 'Jenis kegiatan', tema: 'Tema', deskripsi: 'Deskripsi', manfaat: 'Manfaat', target_peserta: 'Target peserta',
  ringkasan: 'Ringkasan', pemateri: 'Pemateri', pemateri_peran: 'Peran pemateri', meeting_url: 'Link pertemuan',
  tanggal_mulai: 'Tanggal mulai', tanggal_selesai: 'Tanggal selesai', tanggal_list: 'Tanggal pelaksanaan',
  waktu_mulai: 'Jam mulai', waktu_selesai: 'Jam selesai', pembukaan: 'Pembukaan pendaftaran', penutupan: 'Penutupan pendaftaran',
  mode: 'Jenis pelaksanaan', kuota: 'Kuota', waiting_list: 'Waiting list', status: 'Status kegiatan',
  status_pendaftaran: 'Status pendaftaran', status_presensi: 'Status absensi', location_id: 'Lokasi', tempat: 'Tempat',
  partner_id: 'Mitra 1', partner2_id: 'Mitra 2', penyelenggara: 'Penyelenggara', poster: 'Poster', image_url: 'Gambar',
};
const KOLOM_TANGGAL = ['tanggal_mulai', 'tanggal_selesai', 'pembukaan', 'penutupan'];
const KOLOM_JAM = ['waktu_mulai', 'waktu_selesai'];

/** Nilai kolom yang dapat dibandingkan & ditampilkan (tanggal ISO, jam HH:MM, teks dipangkas) */
function nilaiRiwayat(col, v) {
  if (v === undefined || v === null || v === '') return null;
  if (KOLOM_TANGGAL.includes(col)) return toISODate(v);
  if (KOLOM_JAM.includes(col)) return String(v).slice(0, 5);
  if (col === 'tanggal_list') {
    try { const l = typeof v === 'string' ? JSON.parse(v) : v; return Array.isArray(l) ? l.map(String).sort().join(', ') : String(v); } catch { return String(v); }
  }
  if (col === 'waiting_list') return Number(v) ? 'Aktif' : 'Nonaktif';
  return String(v).trim();
}

/** Daftar perubahan { field, label, dari, ke } antara baris lama & kolom baru */
function bandingkanKolom(row, data) {
  const out = [];
  for (const [col, baru] of Object.entries(data)) {
    if (!LABEL_KOLOM[col]) continue;
    const dari = nilaiRiwayat(col, row[col]);
    const ke = nilaiRiwayat(col, baru);
    if (dari === ke) continue;
    const pendek = (x) => (x && x.length > 160 ? `${x.slice(0, 157)}…` : x);
    out.push(col === 'poster' || col === 'image_url'
      ? { field: col, label: LABEL_KOLOM[col], dari: dari ? 'ada' : null, ke: ke ? 'diganti' : 'dihapus' }
      : { field: col, label: LABEL_KOLOM[col], dari: pendek(dari), ke: pendek(ke) });
  }
  return out;
}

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
  if (user && user.role === 'mitra' && isPartnerOf(row, user.partnerId)) return workshop;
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
    if (scope.partnerId && !isPartnerOf(row, scope.partnerId)) throw forbidden('Kegiatan ini bukan milik instansi Anda');
    if (scope.publicOnly && STATUS_BELUM_PUBLIK.includes(row.status)) throw notFound('Kegiatan tidak ditemukan');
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

    // Template sertifikat kegiatan (dipakai Humas untuk melihat bentuk sertifikat kegiatan bermitra)
    const [[tpl]] = await this.repository.db.query(
      'SELECT id FROM certificate_templates WHERE workshop_id = ? ORDER BY (partner_id IS NOT NULL) DESC, id DESC LIMIT 1', [row.id]
    );
    workshop.templateSertifikatId = tpl ? tpl.id : null;
    if (['humas', 'mitra'].includes(user.role)) {
      // Kode presensi DINAMIS (berganti tiap 30 detik) dari sesi absensi aktif
      const [[tok]] = await this.repository.db.query('SELECT token, expires_at FROM attendance_tokens WHERE workshop_id = ? AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [row.id]);
      workshop.kodePresensiAktif = tok ? { ...kodeAktif(row.id, tok.token), expiresAt: new Date(String(tok.expires_at).replace(' ', 'T') + '+07:00').toISOString() } : null;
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
        presensi.push({ id: a.id, registrationId: r.id, attendanceId: a.id, nama: r.nama, namaPeserta: r.nama, kegiatan: row.nama, kegiatanId: row.id, tanggal: toISODate(a.tanggal), waktu, waktuPresensi: waktu, status: st, statusKehadiran: st, metode: a.method, fileName: a.file_name, fileUrl: storage.publicUrl(a.file_data), alasanTolak: a.alasan_tolak });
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

    // Penyelenggara -> mitra pertama & (opsional) mitra kedua. "UNAND" / kosong = tanpa mitra.
    const cariMitra = async (id, nama) => {
      if (!id && (!nama || nama === 'UNAND' || nama === 'Universitas Andalas')) return null;
      const p = id ? await this.repository.findPartnerById(id) : await this.repository.findPartnerByName(nama);
      if (!p) throw badRequest(`Mitra "${nama || id}" tidak terdaftar`);
      // Tanpa akun mitra aktif tidak ada yang dapat melengkapi, menyetujui, maupun menandatangani
      const pakaiSebelumnya = existing && [existing.partner_id, existing.partner2_id].includes(p.id);
      if (!pakaiSebelumnya && !(await this.repository.partnerHasActiveAccount(p.id))) {
        throw unprocessable(`${p.nama} belum memiliki akun mitra aktif. Buat akunnya di menu Kelola Pengguna terlebih dahulu.`);
      }
      return { id: p.id };
    };
    const ubahMitra1 = body.penyelenggara !== undefined || body.partnerId !== undefined;
    const ubahMitra2 = body.penyelenggara2 !== undefined || body.partner2Id !== undefined;
    if (ubahMitra1 || ubahMitra2) {
      const p1 = ubahMitra1 ? await cariMitra(body.partnerId, body.penyelenggara) : (existing?.partner_id ? { id: existing.partner_id } : null);
      const p2 = ubahMitra2 ? await cariMitra(body.partner2Id, body.penyelenggara2) : (existing?.partner2_id ? { id: existing.partner2_id } : null);
      if (p2 && !p1) throw badRequest('Pilih mitra pertama sebelum menambahkan mitra kedua');
      if (p1 && p2 && p1.id === p2.id) throw badRequest('Mitra kedua harus berbeda dengan mitra pertama');
      data.partner_id = p1 ? p1.id : null;
      data.partner2_id = p1 && p2 ? p2.id : null;
      if (ubahMitra1) data.penyelenggara = (p1 && body.penyelenggara) || (p1 ? existing?.penyelenggara || 'Mitra' : 'Universitas Andalas');
      // Mitra kegiatan yang sudah berjalan tidak dapat diganti (hak kelola & tanda tangan sudah melekat)
      if (existing && existing.status !== 'draft'
        && (data.partner_id !== (existing.partner_id || null) || data.partner2_id !== (existing.partner2_id || null))) {
        throw unprocessable('Mitra penyelenggara hanya dapat diubah selama kegiatan masih draf');
      }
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
    // Periode pendaftaran: pembukaan ≤ penutupan ≤ tanggal kegiatan dimulai
    // (pada hari pelaksanaan, pendaftaran otomatis berakhir saat jam mulai kegiatan)
    const iso = (v) => (v ? toISODate(v) : null);
    const buka = data.pembukaan !== undefined ? iso(data.pembukaan) : iso(existing?.pembukaan);
    const tutup = data.penutupan !== undefined ? iso(data.penutupan) : iso(existing?.penutupan);
    const mulaiKegiatan = data.tanggal_mulai !== undefined ? iso(data.tanggal_mulai) : iso(existing?.tanggal_mulai);
    const cekPeriode = ['pembukaan', 'penutupan', 'tanggal_mulai'].some((k) => data[k] !== undefined);
    if (cekPeriode && buka && tutup && tutup < buka) throw badRequest('Penutupan pendaftaran tidak boleh sebelum pembukaan pendaftaran');
    if (cekPeriode && tutup && mulaiKegiatan && tutup > mulaiKegiatan) throw badRequest('Penutupan pendaftaran paling lambat pada tanggal kegiatan dimulai');
    if (cekPeriode && buka && mulaiKegiatan && buka > mulaiKegiatan) throw badRequest('Pembukaan pendaftaran harus sebelum kegiatan dimulai');
    if (body.meetingUrl !== undefined && body.meetingUrl && !/^https?:\/\//i.test(String(body.meetingUrl).trim())) throw badRequest('Link pertemuan harus diawali http:// atau https://');
    return data;
  }

  async create(body, user) {
    if (user.role === 'mitra') return this.createByMitra(body, user);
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
    if (data.status_pendaftaran === undefined) {
      const target = targetStatusPendaftaran(data);
      if (target) data.status_pendaftaran = target;
    }
    if (!data.penyelenggara) data.penyelenggara = 'Universitas Andalas';
    if (data.partner_id) {
      // Kegiatan bermitra: draf dari Humas → dilengkapi & disetujui mitra → disetujui Humas → tampil ke peserta
      if (STATUS_BELUM_PUBLIK.includes(data.status) || data.status === 'publik') data.status = 'draft';
      if (body.sumber === undefined) data.sumber = 'Mitra';
    }
    const id = await this.repository.create(data);
    await require('../../services/audit.service').audit({ action: 'workshop.create', entity: 'workshop', entityId: id, user, description: `Membuat kegiatan "${data.nama}" (status ${data.status})` });
    if (data.partner_id) {
      await this.notifyPartners({ partner_id: data.partner_id, partner2_id: data.partner2_id }, {
        judul: 'Draf Kegiatan Baru dari Humas',
        deskripsi: `${data.nama} — lengkapi detail kegiatan lalu setujui untuk diajukan ke Humas`,
        link: `/mitra/kegiatan-kerja-sama/${id}`,
      });
    }
    return this.detail(id, user);
  }

  /**
   * Mitra membuat kegiatan:
   *  - kolaborasi dengan mitra lain (penyelenggara2 / partner2Id) → draf; instansi pembuat dianggap
   *    sudah setuju. Mitra kedua meninjau & boleh mengedit, lalu klik "Buat Kegiatan" → diajukan ke Humas.
   *  - kolaborasi dengan UNAND (tanpa mitra kedua) → langsung diajukan ke Humas.
   * Humas lalu menerima (dipublikasikan ke peserta) atau menolak.
   */
  async createByMitra(body, user) {
    if (!user.partnerId) throw forbidden('Akun mitra belum terhubung ke instansi');
    const [[saya]] = await this.repository.db.query('SELECT id, nama FROM partners WHERE id = ?', [user.partnerId]);
    if (!saya) throw forbidden('Instansi mitra tidak ditemukan');
    // Penyelenggara pertama selalu instansi pembuat; mitra kedua opsional
    const input = { ...body, partnerId: saya.id, penyelenggara: saya.nama, status: undefined };
    if (body.partner2Id === undefined && body.penyelenggara2 === undefined) input.penyelenggara2 = '';
    const data = await this.toColumns(input);
    if (!data.nama) throw badRequest('Judul kegiatan wajib diisi');
    if (!data.tanggal_mulai) throw badRequest('Tanggal mulai wajib diisi');
    if (String(data.tanggal_mulai) < todayWIB()) throw badRequest('Tanggal mulai kegiatan tidak boleh tanggal yang sudah lewat');
    let slug = slugify(data.nama);
    let i = 2;
    while (await this.repository.slugExists(slug)) slug = `${slugify(data.nama)}-${i++}`;
    const kolaborasiMitra = Boolean(data.partner2_id);
    Object.assign(data, {
      slug, created_by: user.id, sumber: 'Mitra', partner_id: saya.id, penyelenggara: saya.nama,
      setuju_mitra1_at: new Date(), setuju_mitra1_by: user.id,
      status: kolaborasiMitra ? 'draft' : 'diajukan',
      diajukan_humas_at: kolaborasiMitra ? null : new Date(),
    });
    const id = await this.repository.create(data);
    const notifier = require('../../services/notifier.service');
    if (kolaborasiMitra) {
      await notifier.notify({ roleCode: 'mitra', partnerId: data.partner2_id }, {
        judul: 'Ajakan Kolaborasi Kegiatan',
        deskripsi: `${saya.nama} mengajak instansi Anda menyelenggarakan "${data.nama}" — tinjau, edit bila perlu, lalu klik Buat Kegiatan`,
        link: `/mitra/kegiatan-kerja-sama/${id}`,
      });
    } else {
      await notifier.notify({ roleCode: 'humas' }, {
        judul: 'Pengajuan Kegiatan dari Mitra',
        deskripsi: `${saya.nama} mengajukan "${data.nama}" bersama UNAND — tinjau lalu terima atau tolak`,
        link: `/humas/kelola-kegiatan/${id}`,
      });
    }
    const { audit } = require('../../services/audit.service');
    await audit({ action: 'workshop.create_by_partner', entity: 'workshop', entityId: id,
      description: `${saya.nama} membuat kegiatan "${data.nama}" ${kolaborasiMitra ? 'bersama mitra lain (menunggu tinjauan mitra kedua)' : 'bersama UNAND (diajukan ke Humas)'}` });
    return this.detail(id, user);
  }

  /**
   * Absensi dibuka / ditutup Humas → kabari mitra penyelenggara (bisa melihat absensi & mencatat
   * hadir manual) dan peserta terdaftar (scan QR / isi kode).
   */
  async notifyPresensi(row, statusPresensi) {
    const notifier = require('../../services/notifier.service');
    const dibuka = statusPresensi === 'dibuka';
    if (!['dibuka', 'ditutup'].includes(statusPresensi)) return;
    await this.notifyPartners(row, {
      judul: dibuka ? 'Absensi Dibuka' : 'Absensi Ditutup',
      deskripsi: `${row.nama} — ${dibuka ? 'peserta sudah bisa presensi. Pantau kehadiran & catat hadir manual dari halaman kegiatan' : 'sesi presensi telah ditutup'}`,
      link: `/mitra/kegiatan-kerja-sama/${row.id}`,
    });
    if (!dibuka) return;
    const [regs] = await this.repository.db.query("SELECT user_id FROM registrations WHERE workshop_id = ? AND status = 'terdaftar'", [row.id]);
    for (const r of regs) {
      await notifier.notify({ userId: r.user_id }, {
        judul: 'Absensi sudah dibuka',
        deskripsi: `${row.nama} — ${row.mode === 'online' ? 'masukkan kode presensi dari panitia' : 'scan QR presensi di lokasi kegiatan'}`,
        link: `/peserta/workshop-saya?presensi=${row.slug}`,
      }, { email: false });
    }
  }

  /** Kegiatan dinyatakan selesai → pihak lain diberi tahu & diarahkan ke langkah sertifikat */
  async notifySelesai(row, user) {
    const notifier = require('../../services/notifier.service');
    const oleh = user.role === 'mitra' ? 'mitra penyelenggara' : 'Humas';
    if (row.partner_id) {
      await this.notifyPartners(row, {
        judul: 'Kegiatan Selesai', deskripsi: `${row.nama} dinyatakan selesai oleh ${oleh} — siapkan template sertifikat lalu tanda tangani`,
        link: `/mitra/kegiatan-kerja-sama/${row.id}`,
      }, { kecuali: user.role === 'mitra' ? user.partnerId : null });
    }
    if (user.role !== 'humas') {
      await notifier.notify({ roleCode: 'humas' }, {
        judul: 'Kegiatan Selesai', deskripsi: `${row.nama} dinyatakan selesai oleh ${oleh}`, link: `/humas/kelola-kegiatan/${row.id}`,
      });
    }
    // Kegiatan online tidak membuka absensi susulan: absensi tutup pada jam selesai kegiatan
  }

  /** Kegiatan dibatalkan → peserta terdaftar/antre & mitra penyelenggara diberi tahu */
  async notifyBatal(row, user) {
    const notifier = require('../../services/notifier.service');
    const [regs] = await this.repository.db.query("SELECT user_id FROM registrations WHERE workshop_id = ? AND status IN ('terdaftar', 'waiting')", [row.id]);
    for (const r of regs) {
      await notifier.notify({ userId: r.user_id }, {
        judul: 'Kegiatan Dibatalkan', deskripsi: `${row.nama} dibatalkan oleh panitia. Mohon maaf atas ketidaknyamanannya.`, link: '/peserta/workshop-saya',
      });
    }
    if (row.partner_id) {
      await this.notifyPartners(row, { judul: 'Kegiatan Dibatalkan', deskripsi: `${row.nama} dibatalkan oleh ${user.role === 'humas' ? 'Humas' : 'penyelenggara'}`, link: `/mitra/kegiatan-kerja-sama/${row.id}` });
    }
    const { audit } = require('../../services/audit.service');
    await audit({ action: 'workshop.cancel', entity: 'workshop', entityId: row.id, description: `Kegiatan "${row.nama}" dibatalkan (${regs.length} peserta diberi tahu)` });
  }

  /** Kirim notifikasi ke seluruh mitra penyelenggara kegiatan */
  async notifyPartners(row, isi, { kecuali = null } = {}) {
    const notifier = require('../../services/notifier.service');
    for (const pid of partnersOf(row)) {
      if (pid === kecuali) continue;
      await notifier.notify({ roleCode: 'mitra', partnerId: pid }, isi);
    }
  }

  /**
   * Hak ubah kegiatan bermitra:
   *  - Mitra: detail hanya saat draf; setelah dipublikasikan hanya hal operasional (presensi, pendaftaran, link, berlangsung/selesai)
   *  - Humas: hanya saat draf (memperbaiki draf / mitra); setelah itu cukup memantau, menyetujui, atau membatalkan
   */
  guardUpdate(row, body, user) {
    const kunci = kunciTerisi(body);
    if (user.role === 'mitra') {
      if (kunci.some((k) => KUNCI_MITRA.includes(k))) throw forbidden('Mitra penyelenggara kegiatan hanya dapat diatur oleh Humas');
      if (row.status === 'ditolak') throw unprocessable('Kegiatan ini ditolak Humas dan tidak dapat diubah');
      if (body.statusPresensi !== undefined && body.statusPresensi !== row.status_presensi) {
        throw forbidden('Absensi dibuka dan ditutup oleh Humas. Mitra dapat melihat absensi dan mencatat kehadiran manual.');
      }
      if (body.status !== undefined && body.status !== row.status) {
        const boleh = ['berlangsung', 'selesai'].includes(body.status) && ['publik', 'berlangsung'].includes(row.status);
        if (!boleh) throw unprocessable('Mitra hanya dapat menandai kegiatan yang sudah dipublikasikan sebagai berlangsung atau selesai');
      }
      const detail = kunci.filter((k) => !KUNCI_OPERASIONAL.includes(k));
      if (detail.length && row.status !== 'draft') {
        throw unprocessable(row.status === 'diajukan'
          ? 'Kegiatan sedang menunggu persetujuan Humas dan tidak dapat diedit'
          : 'Detail kegiatan yang sudah dipublikasikan tidak dapat diubah');
      }
      return;
    }
    if (user.role === 'humas' && row.partner_id) {
      // Humas (administrator) dapat mengedit detail kegiatan bermitra kapan saja.
      // Publikasi tetap lewat persetujuan: draf bermitra baru bisa dipublikasikan setelah seluruh mitra setuju.
      if (body.status === undefined || body.status === row.status || ['draft', 'dibatalkan'].includes(body.status)) return;
      if (body.status === 'publik') {
        const sudahPernahTerbit = ['publik', 'berlangsung', 'selesai'].includes(row.status);
        const semuaSetuju = partnersOf(row).every((_, i) => row[`setuju_mitra${i + 1}_at`]);
        if (sudahPernahTerbit || row.status === 'diajukan' || (row.status === 'draft' && semuaSetuju)) return;
      }
      throw unprocessable('Kegiatan bermitra dipublikasikan setelah disetujui seluruh mitra');
    }
  }

  /** Mitra menyetujui draf; bila seluruh mitra sudah setuju, kegiatan diajukan ke Humas */
  async setujuiMitra(id, user) {
    const row = await this.getRow(id, user);
    const slot = partnerSlot(row, user.partnerId);
    if (!slot) throw forbidden('Kegiatan ini bukan milik instansi Anda');
    if (row.status !== 'draft') {
      throw unprocessable(row.status === 'diajukan' ? 'Kegiatan sudah diajukan dan menunggu persetujuan Humas'
        : row.status === 'ditolak' ? 'Kegiatan ini ditolak Humas' : 'Kegiatan sudah dipublikasikan');
    }
    if (row[`setuju_mitra${slot}_at`]) throw unprocessable('Instansi Anda sudah menyetujui draf ini');
    if (!row.nama || !row.tanggal_mulai) throw unprocessable('Lengkapi judul dan jadwal kegiatan sebelum menyetujui');
    const data = { [`setuju_mitra${slot}_at`]: new Date(), [`setuju_mitra${slot}_by`]: user.id };
    const semuaSetuju = partnersOf(row).every((_, i) => i + 1 === slot || row[`setuju_mitra${i + 1}_at`]);
    if (semuaSetuju) Object.assign(data, { status: 'diajukan', diajukan_humas_at: new Date() });
    await this.repository.update(row.id, data);
    const notifier = require('../../services/notifier.service');
    if (semuaSetuju) {
      await notifier.notify({ roleCode: 'humas' }, {
        judul: 'Pengajuan Kegiatan dari Mitra', deskripsi: `${row.nama} — seluruh mitra sudah menyetujui, tinjau lalu terima atau tolak`,
        link: `/humas/kelola-kegiatan/${row.id}`,
      });
      await this.notifyPartners(row, {
        judul: 'Kegiatan Diajukan ke Humas', deskripsi: `${row.nama} — seluruh mitra sudah menyetujui, menunggu keputusan Humas`,
        link: `/mitra/kegiatan-kerja-sama/${row.id}`,
      }, { kecuali: user.partnerId });
    } else {
      await this.notifyPartners(row, {
        judul: 'Mitra Lain Sudah Menyetujui Draf', deskripsi: `${row.nama} — tinjau draf lalu berikan persetujuan Anda agar diajukan ke Humas`,
        link: `/mitra/kegiatan-kerja-sama/${row.id}`,
      }, { kecuali: user.partnerId });
    }
    const { audit } = require('../../services/audit.service');
    await audit({ action: 'workshop.partner_approve', entity: 'workshop', entityId: row.id,
      description: `Mitra ${slot} menyetujui draf "${row.nama}"${semuaSetuju ? ' — diajukan ke Humas' : ''}` });
    return this.detail(row.id, user);
  }

  /** Humas menyetujui (publikasi ke peserta) atau menolak (kembali ke draf + catatan) kegiatan bermitra */
  async keputusanHumas(id, body, user) {
    const row = await this.getRow(id, user);
    if (!row.partner_id) throw unprocessable('Hanya kegiatan bermitra yang memerlukan persetujuan');
    if (row.status !== 'diajukan') throw unprocessable('Kegiatan belum diajukan oleh seluruh mitra');
    const { audit } = require('../../services/audit.service');
    if (body?.keputusan === 'setujui') {
      await this.repository.update(row.id, { status: 'publik', catatan_revisi: null });
      await this.notifyPartners(row, { judul: 'Kegiatan Diterima Humas', deskripsi: `${row.nama} sudah dipublikasikan dan tampil untuk peserta`, link: `/mitra/kegiatan-kerja-sama/${row.id}` });
      await audit({ action: 'workshop.approve', entity: 'workshop', entityId: row.id, description: `Humas menyetujui & mempublikasikan "${row.nama}"` });
    } else if (body?.keputusan === 'tolak') {
      // Ditolak: kegiatan tidak dipublikasikan & tidak pernah tampil ke peserta
      const catatan = String(body.catatan || '').trim();
      if (catatan.length < 5) throw badRequest('Tuliskan alasan penolakan untuk mitra (minimal 5 karakter)');
      await this.repository.update(row.id, {
        status: 'ditolak', catatan_revisi: catatan.slice(0, 500), ditolak_at: new Date(),
        status_pendaftaran: 'ditutup', status_presensi: 'ditutup',
      });
      await this.notifyPartners(row, { judul: 'Kegiatan Ditolak Humas', deskripsi: `${row.nama} tidak dipublikasikan · Alasan: ${catatan}`.slice(0, 500), link: `/mitra/kegiatan-kerja-sama/${row.id}` });
      await audit({ action: 'workshop.reject', entity: 'workshop', entityId: row.id, description: `Humas menolak pengajuan "${row.nama}" (tidak dipublikasikan)`, meta: { catatan } });
    } else {
      throw badRequest("Keputusan harus 'setujui' atau 'tolak'");
    }
    return this.detail(row.id, user);
  }

  async update(id, body, user) {
    const row = await this.getRow(id, user);
    this.guardUpdate(row, body, user);
    // Jadwal pelaksanaan sudah lewat / kegiatan selesai → absensi tidak dapat dibuka lagi
    if (body.statusPresensi === 'dibuka' && row.status_presensi !== 'dibuka') {
      const akhir = akhirJadwal(row);
      if (['selesai', 'dibatalkan'].includes(row.status) || (akhir && new Date() >= akhir)) {
        throw unprocessable('Jadwal pelaksanaan kegiatan sudah lewat, sehingga absensi tidak dapat dibuka lagi.');
      }
    }
    // Mitra tidak mengubah status lewat form detail (mis. tombol simpan mengirim status yang sama)
    if (user.role === 'mitra' && body.status === row.status) body = { ...body, status: undefined };
    const data = await this.toColumns(body, row);
    if (data.nama === '') throw badRequest('Judul kegiatan wajib diisi');
    // Draf bermitra berubah:
    //  - diedit Humas → persetujuan seluruh mitra diulang
    //  - diedit mitra peninjau → cukup persetujuan instansinya sendiri yang diulang, sehingga klik
    //    "Buat Kegiatan" setelah mengedit langsung mengajukan kegiatan ke Humas
    const ubahDetail = kunciTerisi(body).some((k) => !KUNCI_OPERASIONAL.includes(k));
    // Dibatalkan: pendaftaran & absensi ikut ditutup
    if (data.status === 'dibatalkan') Object.assign(data, { status_pendaftaran: 'ditutup', status_presensi: 'ditutup' });
    // Humas menerbitkan pengajuan mitra lewat form edit = menyetujui pengajuan
    if (user.role === 'humas' && row.status === 'diajukan' && data.status === 'publik') data.catatan_revisi = null;
    if (row.status === 'draft' && (row.partner_id || data.partner_id) && ubahDetail) {
      const slot = user.role === 'mitra' ? partnerSlot(row, user.partnerId) : 0;
      if (slot) Object.assign(data, { [`setuju_mitra${slot}_at`]: null, [`setuju_mitra${slot}_by`]: null });
      else Object.assign(data, { setuju_mitra1_at: null, setuju_mitra1_by: null, setuju_mitra2_at: null, setuju_mitra2_by: null });
    }
    // Periode/jadwal diubah tanpa memilih status pendaftaran → status pendaftaran dihitung ulang dari periode
    const ubahPeriode = ['pembukaan', 'penutupan', 'tanggal_mulai', 'tanggal_list', 'waktu_mulai', 'status'].some((k) => data[k] !== undefined);
    if (ubahPeriode && data.status_pendaftaran === undefined && data.status !== 'dibatalkan') {
      const target = targetStatusPendaftaran({ ...row, ...data });
      if (target && target !== row.status_pendaftaran) data.status_pendaftaran = target;
    }
    // Humas menambahkan mitra pada draf UNAND → tetap draf (tidak langsung terbit) & mitra diberi tahu
    const mitraBaru = !row.partner_id && data.partner_id;
    if (mitraBaru && row.status === 'draft' && data.status && data.status !== 'dibatalkan') data.status = 'draft';
    await this.repository.update(row.id, data);
    const perubahan = bandingkanKolom(row, data);
    if (perubahan.length) {
      const { audit } = require('../../services/audit.service');
      await audit({
        action: 'workshop.update', entity: 'workshop', entityId: row.id, user,
        description: `Mengubah ${perubahan.map((p) => p.label.toLowerCase()).join(', ')} pada "${data.nama || row.nama}"`,
        meta: { perubahan },
      });
    }
    if (mitraBaru) {
      await this.notifyPartners({ partner_id: data.partner_id, partner2_id: data.partner2_id }, {
        judul: 'Draf Kegiatan Baru dari Humas', deskripsi: `${data.nama || row.nama} — lengkapi detail kegiatan lalu setujui`, link: `/mitra/kegiatan-kerja-sama/${row.id}`,
      });
    }
    if (data.status === 'dibatalkan' && row.status !== 'dibatalkan') await this.notifyBatal(row, user);
    if (user.role === 'humas' && row.partner_id && row.status === 'diajukan' && data.status === 'publik') {
      await this.notifyPartners(row, { judul: 'Kegiatan Diterima Humas', deskripsi: `${row.nama} sudah dipublikasikan dan tampil untuk peserta`, link: `/mitra/kegiatan-kerja-sama/${row.id}` });
    }
    if (data.status === 'selesai' && row.status !== 'selesai') {
      await this.repository.completeRegistrations(row.id);
      // Permintaan tanda tangan sertifikat otomatis (require lambat: hindari dependensi melingkar)
      await require('../certificates/certificates.service').ensureSubmission(row.id);
      await this.notifySelesai(row, user);
    }
    if (data.status_presensi && data.status_presensi !== row.status_presensi) {
      if (data.status_presensi === 'dibuka') await this.ensureAttendanceCode(row.id, user);
      await this.notifyPresensi(row, data.status_presensi);
    }
    // Kuota dinaikkan / dibuat tak terbatas → isi kursi baru dari waiting list
    const finalStatus = data.status || row.status;
    if (data.kuota !== undefined && !['selesai', 'dibatalkan'].includes(finalStatus)) {
      const seats = await registrationsRepository.transaction((conn) => fillSeats(row.id, conn));
      await notifyPromoted(seats);
    }
    return this.detail(row.id, user);
  }

  /**
   * Status pendaftaran otomatis mengikuti periode pendaftaran (dicek scheduler tiap menit).
   * Pendaftaran yang sudah DITUTUP (otomatis atau manual oleh Humas/mitra) tidak dibuka kembali;
   * untuk membukanya lagi ubah periode pendaftaran di form kegiatan. Mengembalikan jumlah yang berubah.
   */
  async syncRegistrationStatus(now = new Date()) {
    const [rows] = await this.repository.db.query(
      `SELECT id, nama, status, status_pendaftaran, pembukaan, penutupan, tanggal_mulai, tanggal_selesai, tanggal_list, waktu_mulai
         FROM workshops WHERE status IN ('publik', 'berlangsung') AND status_pendaftaran <> 'ditutup'`
    );
    const berubah = [];
    const ids = [];
    for (const r of rows) {
      const target = targetStatusPendaftaran(r, now);
      if (!target || target === r.status_pendaftaran) continue;
      await this.repository.update(r.id, { status_pendaftaran: target });
      berubah.push(`${r.nama} (${r.status_pendaftaran} → ${target})`);
      ids.push(r.id);
    }
    if (berubah.length) {
      const { audit } = require('../../services/audit.service');
      await audit({ action: 'workshop.auto_registration', entity: 'workshop', meta: { ids }, description: `Status pendaftaran otomatis mengikuti periode: ${berubah.join(', ').slice(0, 450)}` });
      require('../../services/realtime.service').broadcast('change', { resource: 'workshops', method: 'AUTO', by: null, at: Date.now() });
    }
    return berubah.length;
  }

  /**
   * Status kegiatan otomatis mengikuti jadwal (WIB), dicek scheduler tiap menit:
   *  - publik → BERLANGSUNG saat jam mulai sesi pertama tiba,
   *  - publik/berlangsung → SELESAI saat jam selesai sesi terakhir lewat — sama seperti Humas
   *    menandai selesai: absensi ditutup, pendaftaran peserta selesai, dan permintaan tanda
   *    tangan sertifikat dibuat otomatis.
   * Mengembalikan jumlah kegiatan yang menjadi selesai.
   */
  async autoCompleteFinished(now = new Date()) {
    const { workshopDays, hhmm } = require('../../utils/format.util');
    const [rows] = await this.repository.db.query(
      `SELECT id, nama, status, tanggal_mulai, tanggal_selesai, tanggal_list, waktu_mulai, waktu_selesai
         FROM workshops WHERE status IN ('publik', 'berlangsung') AND tanggal_mulai <= ?`,
      [new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10)]
    );
    const selesai = [];
    const mulai = [];
    for (const r of rows) {
      const days = workshopDays(r.tanggal_mulai, r.tanggal_selesai, r.tanggal_list);
      if (!days.length) continue;
      const awal = new Date(`${days[0]}T${hhmm(r.waktu_mulai) || '00:00'}:00+07:00`);
      const akhir = new Date(`${days[days.length - 1]}T${hhmm(r.waktu_selesai) || '23:59'}:00+07:00`);
      if (now >= akhir) selesai.push(r);
      else if (r.status === 'publik' && now >= awal) mulai.push(r);
    }
    for (const r of mulai) await this.repository.update(r.id, { status: 'berlangsung' });
    for (const r of selesai) {
      await this.repository.update(r.id, { status: 'selesai', status_presensi: 'ditutup' });
      await this.repository.completeRegistrations(r.id);
      await require('../certificates/certificates.service').ensureSubmission(r.id);
    }
    const { audit } = require('../../services/audit.service');
    if (mulai.length) {
      await audit({ action: 'workshop.auto_start', entity: 'workshop', meta: { ids: mulai.map((r) => r.id) }, description: `${mulai.length} kegiatan otomatis berstatus berlangsung (jam mulai tiba): ${mulai.map((r) => r.nama).join(', ').slice(0, 400)}` });
    }
    if (selesai.length) {
      await audit({ action: 'workshop.auto_complete', entity: 'workshop', meta: { ids: selesai.map((r) => r.id) }, description: `${selesai.length} kegiatan otomatis ditandai selesai karena jadwal pelaksanaan sudah lewat: ${selesai.map((r) => r.nama).join(', ').slice(0, 400)}` });
    }
    if (mulai.length || selesai.length) {
      require('../../services/realtime.service').broadcast('change', { resource: 'workshops', method: 'AUTO', by: null, at: Date.now() });
    }
    return selesai.length;
  }

  /**
   * Absensi kegiatan (online & offline) ditutup otomatis tepat pada jam selesai sesi hari itu (WIB).
   * Dipanggil scheduler tiap menit; peserta juga ditolak langsung saat jam lewat (attendance.service).
   */
  async closeExpiredAttendance(now = new Date()) {
    const { onlineAttendanceDeadline } = require('../../utils/format.util');
    const [rows] = await this.repository.db.query(
      `SELECT id, nama, slug, mode, status, status_presensi, tanggal_mulai, tanggal_selesai, tanggal_list, waktu_selesai, partner_id, partner2_id
         FROM workshops WHERE status_presensi = 'dibuka' AND status NOT IN ('dibatalkan', 'draft', 'diajukan', 'ditolak')`
    );
    const ditutup = rows.filter((r) => { const d = onlineAttendanceDeadline(r); return d && now >= d.batas; });
    const notifier = require('../../services/notifier.service');
    for (const r of ditutup) {
      await this.repository.update(r.id, { status_presensi: 'ditutup' });
      await this.notifyPresensi(r, 'ditutup');
      await notifier.notify({ roleCode: 'humas' }, {
        judul: 'Absensi Ditutup Otomatis', deskripsi: `${r.nama} — jam selesai kegiatan sudah lewat, absensi ${r.mode === 'online' ? 'online' : 'kegiatan'} ditutup`, link: `/humas/kelola-kegiatan/${r.id}`,
      });
    }
    if (ditutup.length) {
      const { audit } = require('../../services/audit.service');
      await audit({ action: 'attendance.auto_close', entity: 'workshop', meta: { ids: ditutup.map((r) => r.id) }, description: `Absensi ditutup otomatis (jam selesai lewat): ${ditutup.map((r) => r.nama).join(', ').slice(0, 400)}` });
      require('../../services/realtime.service').broadcast('change', { resource: 'workshops', method: 'AUTO', by: null, at: Date.now() });
    }
    return ditutup.length;
  }

  /** Kode presensi aktif (dibuat otomatis saat absensi dibuka; berlaku 3 jam) */
  async ensureAttendanceCode(workshopId, user) {
    const [[active]] = await this.repository.db.query('SELECT id FROM attendance_tokens WHERE workshop_id = ? AND expires_at > NOW() LIMIT 1', [workshopId]);
    if (active) return;
    // Benih acak sesi; kode yang ditampilkan berganti setiap 30 detik (utils/qrRotasi.util.js)
    const token = crypto.randomBytes(8).toString('hex');
    await this.repository.db.query('INSERT INTO attendance_tokens SET ?', [{ workshop_id: workshopId, token, expires_at: new Date(Date.now() + 180 * 60000), created_by: user ? user.id : null }]);
  }

  /**
   * Riwayat perubahan kegiatan dari audit log: perubahan isi (dengan selisih per kolom),
   * persetujuan, pembatalan, dan perubahan status otomatis oleh sistem.
   * Humas: semua kegiatan; mitra: kegiatan instansinya (dibatasi getRow).
   */
  async riwayat(id, user) {
    const row = await this.getRow(id, user);
    const [rows] = await this.repository.db.query(
      `SELECT id, action, description, user_nama, user_role, meta, created_at FROM audit_logs
        WHERE entity = 'workshop' AND (entity_id = ? OR (entity_id IS NULL AND JSON_CONTAINS(JSON_EXTRACT(meta, '$.ids'), CAST(? AS JSON))))
        ORDER BY created_at DESC, id DESC LIMIT 200`,
      [row.id, String(row.id)]
    );
    return rows.map((r) => {
      const meta = typeof r.meta === 'string' ? JSON.parse(r.meta) : (r.meta || {});
      return {
        id: r.id,
        waktu: r.created_at,
        aksi: r.action,
        deskripsi: r.description,
        oleh: r.user_nama || 'Sistem',
        peran: r.user_role || 'sistem',
        perubahan: Array.isArray(meta?.perubahan) ? meta.perubahan : [],
      };
    });
  }

  /** Humas atau Mitra penyelenggara mengubah link pertemuan online (Zoom/Meet) */
  async updateMeetingLink(id, meetingUrl, user) {
    const row = await this.getRow(id, user);
    if (row.mode !== 'online') throw unprocessable('Link pertemuan hanya untuk kegiatan online');
    const url = String(meetingUrl || '').trim();
    if (url && !/^https?:\/\//i.test(url)) throw badRequest('Link pertemuan harus diawali http:// atau https://');
    await this.repository.update(row.id, { meeting_url: url || null });
    const perubahanLink = bandingkanKolom(row, { meeting_url: url || null });
    if (perubahanLink.length) {
      const { audit } = require('../../services/audit.service');
      await audit({ action: 'workshop.update', entity: 'workshop', entityId: row.id, user, description: `Mengubah link pertemuan pada "${row.nama}"`, meta: { perubahan: perubahanLink } });
    }
    return this.detail(row.id, user);
  }

  async remove(id, user) {
    const row = await this.getRow(id, user);
    await this.repository.remove(row.id);
  }
}

module.exports = new WorkshopsService();
