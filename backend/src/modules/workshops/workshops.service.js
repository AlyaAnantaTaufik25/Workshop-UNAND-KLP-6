const workshopsRepository = require('./workshops.repository');
const crypto = require('crypto');
const todayWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const { serializeWorkshop, serializeParticipant, serializeMyRegistration } = require('./workshops.serializer');
const { notFound, forbidden, badRequest, unprocessable, conflict } = require('../../utils/http.util');
const { slugify, formatWaktuPresensi, toISODate, workshopDays, toISOStringWIB } = require('../../utils/format.util');
const { normalisasiForm, parseForm, wajibBelumDijawab, tampilJawaban, urutkanJawaban } = require('../../utils/formPendaftaran.util');
const storage = require('../../services/storage.service');
const { partnersOf, isPartnerOf, partnerSlot, STATUS_BELUM_PUBLIK } = require('../../utils/partner.util');
const { kodeAktif } = require('../../utils/qrRotasi.util');
const microCache = require('../../utils/microCache.util');

const STATUSES = ['draft', 'diajukan', 'publik', 'berlangsung', 'selesai', 'dibatalkan', 'ditolak'];

// Kegiatan bermitra: field yang boleh diubah mitra setelah kegiatan dipublikasikan (operasional harian).
// Absensi (statusPresensi) dibuka & ditutup oleh Humas; mitra melihat statusnya & dapat mencatat hadir manual.
const KUNCI_OPERASIONAL = ['statusPendaftaran', 'statusPresensi', 'meetingUrl', 'status'];
// Penyelenggara kegiatan hanya diatur Humas
const KUNCI_MITRA = ['penyelenggara', 'penyelenggara2', 'partnerId', 'partner2Id', 'sumber', 'abaikanLokasi'];
// Isi body yang benar-benar dikirim (abaikan undefined)
const kunciTerisi = (body) => Object.keys(body || {}).filter((k) => body[k] !== undefined);
const REG_STATUSES = ['belum-dibuka', 'dibuka', 'segera-ditutup', 'ditutup'];
const ATT_STATUSES = ['belum-dibuka', 'dibuka', 'ditutup'];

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
  const { jadwalSesi } = require('../../utils/format.util');
  const [sesi1] = jadwalSesi(row);
  if (sesi1 && now >= new Date(`${sesi1.tanggal}T${sesi1.mulai || '00:00'}:00+07:00`)) return 'ditutup';
  const buka = row.pembukaan ? toISODate(row.pembukaan) : null;
  const tutup = row.penutupan ? toISODate(row.penutupan) : null;
  if (!buka && !tutup) return null;
  const hari = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  if (buka && hari < buka) return 'belum-dibuka';
  if (tutup && hari > tutup) return 'ditutup';
  if (tutup && (Date.parse(`${tutup}T00:00:00Z`) - Date.parse(`${hari}T00:00:00Z`)) / 86400000 <= 2) return 'segera-ditutup';
  return 'dibuka';
}

/**
 * Jadwal yang sudah lewat tidak dapat dipakai (dibuat/diubah). Saat mengedit, sesi yang sudah dimulai
 * boleh dipertahankan selama tanggal & jam mulainya tidak diubah (jam selesainya hanya boleh
 * diubah ke waktu yang belum lewat). Jadwal yang tidak berubah sama sekali selalu lolos.
 */
function pastikanJadwalBelumLewat(lama, baru, now = new Date()) {
  const { jadwalSesi, formatTanggal } = require('../../utils/format.util');
  const sesiBaru = jadwalSesi(baru);
  const sesiLama = lama ? jadwalSesi(lama) : [];
  const kunci = (x) => `${x.tanggal} ${x.mulai || ''}-${x.selesai || ''}`;
  if (lama && sesiBaru.map(kunci).join('|') === sesiLama.map(kunci).join('|')) return;
  const waktu = (tgl, jam, def) => new Date(`${tgl}T${jam || def}:00+07:00`);
  for (const x of sesiBaru) {
    if (waktu(x.tanggal, x.mulai, '00:00') > now) continue;
    const sama = sesiLama.find((y) => y.tanggal === x.tanggal && y.mulai === x.mulai);
    if (sama && waktu(sama.tanggal, sama.mulai, '00:00') <= now) {
      if (x.selesai !== sama.selesai && waktu(x.tanggal, x.selesai, '23:59') <= now) {
        throw badRequest(`Jam selesai sesi ${x.ke} (${formatTanggal(x.tanggal)}) sudah lewat. Pilih jam yang akan datang.`);
      }
      continue;
    }
    throw badRequest(`Jadwal sesi ${x.ke} (${formatTanggal(x.tanggal)}${x.mulai ? ` pukul ${x.mulai}` : ''}) sudah lewat. Pilih tanggal & jam yang akan datang.`);
  }
}

/** Label kolom untuk riwayat perubahan kegiatan */
const LABEL_KOLOM = {
  nama: 'Judul', jenis: 'Jenis kegiatan', tema: 'Tema', deskripsi: 'Deskripsi', manfaat: 'Manfaat', target_peserta: 'Target peserta',
  ringkasan: 'Ringkasan', pemateri: 'Pemateri', pemateri_peran: 'Peran pemateri', meeting_url: 'Link pertemuan',
  tanggal_mulai: 'Tanggal mulai', tanggal_selesai: 'Tanggal selesai', tanggal_list: 'Tanggal pelaksanaan',
  waktu_mulai: 'Jam mulai', waktu_selesai: 'Jam selesai', pembukaan: 'Pembukaan pendaftaran', penutupan: 'Penutupan pendaftaran',
  mode: 'Jenis pelaksanaan', kuota: 'Kuota', status: 'Status kegiatan',
  status_pendaftaran: 'Status pendaftaran', status_presensi: 'Status absensi', location_id: 'Lokasi', tempat: 'Tempat',
  abaikan_lokasi: 'Mode uji lokasi', partner_id: 'Mitra 1', partner2_id: 'Mitra 2', penyelenggara: 'Penyelenggara', poster: 'Poster', image_url: 'Gambar',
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

const daftarNilai = (v) => (Array.isArray(v) ? v : String(v || '').split(','))
  .map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
const tanggalValid = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);

/** Parameter filter katalog dari query string (?tema=a,b&jenis=Seminar&mode=online&dari=&sampai=&adaKuota=1) */
function filterKatalog(q = {}) {
  return {
    tema: daftarNilai(q.tema || q.kategori),
    jenis: daftarNilai(q.jenis),
    mode: ['online', 'offline'].includes(q.mode) ? q.mode : null,
    dari: tanggalValid(q.dari),
    sampai: tanggalValid(q.sampai),
    adaKuota: ['1', 'true', 'ya'].includes(String(q.adaKuota || q.ada_kuota || '').toLowerCase()),
  };
}

/** Validasi & rapikan jadwal per sesi dari form: [{ tanggal, mulai, selesai, judul }] → JSON | null */
function normalisasiJadwalSesi(input) {
  if (input === null || input === '' || (Array.isArray(input) && !input.length)) return null;
  if (!Array.isArray(input)) throw badRequest('Format jadwal sesi tidak valid');
  const jam = (v) => (v ? String(v).slice(0, 5) : null);
  const out = [];
  for (const x of input.slice(0, 60)) {
    const tanggal = String(x?.tanggal || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw badRequest('Tanggal sesi tidak valid');
    const mulai = jam(x.mulai);
    const selesai = jam(x.selesai);
    if ((mulai && !/^\d{2}:\d{2}$/.test(mulai)) || (selesai && !/^\d{2}:\d{2}$/.test(selesai))) throw badRequest('Jam sesi harus berformat JJ:MM');
    if (mulai && selesai && selesai <= mulai) throw badRequest(`Jam selesai sesi ${tanggal} harus setelah jam mulai`);
    out.push({ tanggal, mulai, selesai, judul: String(x.judul || '').trim().slice(0, 120) });
  }
  return JSON.stringify(out);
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
    // Daftar arsip hanya untuk pengelola (Humas/Sekretariat/Mitra); peserta & publik tidak melihat arsip
    const scope = this.scopeFor(user);
    const arsip = !scope.publicOnly && ['1', 'true', 'ya'].includes(String(query.arsip || '').toLowerCase());
    const filter = { ...scope, status: query.status, search: query.search, ...filterKatalog(query), arsip };
    // Katalog dibuka sangat sering (publik, peserta, polling) → hasil kueri + serialisasi di-cache singkat
    // dan dibuang setiap ada perubahan data (utils/microCache.util.js). Data per pengguna ditambahkan di bawah
    // pada salinan dangkal, sehingga isi cache tidak pernah berubah.
    const { rows, dasar } = await microCache.ambil(`katalog:${JSON.stringify(filter)}`, async () => {
      const hasil = await this.repository.findAll(filter);
      return { rows: hasil, dasar: hasil.map(serializeWorkshop) };
    });
    const items = dasar.map((w) => ({ ...w }));
    let bySlug = {};
    if (user && user.role === 'peserta') {
      const mine = await this.myRegistrations(user.id);
      bySlug = Object.fromEntries(mine.map((r) => [r.workshopId, r]));
      items.forEach((w) => { w.myRegistration = bySlug[w.slug] || null; });
    }
    items.forEach((w, i) => gateMeeting(w, rows[i], user, bySlug[w.slug] || null));
    return items;
  }

  /** Tolak (409) bila ruangan sudah dipakai kegiatan lain pada sesi yang beririsan */
  async pastikanRuanganTersedia(row, kecualiId = null) {
    const ruang = require('../../services/jadwalRuangan.service');
    const bentrok = await ruang.cariBentrok(row, kecualiId);
    if (bentrok.length) throw conflict(ruang.pesanBentrok(bentrok), ruang.ringkasBentrok(bentrok));
  }

  /** Pilihan filter katalog: kategori (tema) & jenis kegiatan beserta jumlahnya */
  async kategori() {
    const { tema, jenis } = await this.repository.kategori();
    const map = (r) => ({ nama: r.nama, jumlah: Number(r.jumlah) });
    return { tema: tema.map(map), jenis: jenis.map(map), mode: ['offline', 'online'] };
  }

  /**
   * Rekomendasi kegiatan untuk peserta — kegiatan yang pendaftarannya masih dibuka & belum didaftari,
   * diberi skor dari:
   *  - tema (kategori) yang pernah diikuti  : +5 per kegiatan (paling menentukan)
   *  - jenis kegiatan yang pernah diikuti    : +1 per kegiatan (maks. +2)
   *  - sasaran peserta cocok jenis peserta  : +2 (mis. "Mahasiswa" ⊂ "Mahasiswa dan umum")
   *  - kuota masih tersisa                   : +0,5; segera dimulai sedikit diutamakan
   * Peserta baru (tanpa riwayat) tetap mendapat rekomendasi dari jenis peserta & ketersediaan.
   */
  async rekomendasi(user, query = {}) {
    const limit = Math.min(Math.max(Number(query.limit) || 6, 1), 20);
    const { rows: minat, jenisPeserta } = await this.repository.minatPeserta(user.id);
    const temaSkor = {};
    const jenisSkor = {};
    for (const r of minat) {
      if (r.tema) temaSkor[r.tema] = (temaSkor[r.tema] || 0) + Number(r.n);
      jenisSkor[r.jenis] = (jenisSkor[r.jenis] || 0) + Number(r.n);
    }
    const semua = await this.list(user, {});
    const jp = String(jenisPeserta || '').toLowerCase();
    const sasaranCocok = (target) => {
      const t = String(target || '').toLowerCase();
      if (!jp || !t) return false;
      if (t.includes(jp)) return true;
      // sinonim sederhana pada teks sasaran peserta
      const sinonim = { dosen: ['akademisi', 'peneliti'], profesional: ['praktisi', 'industri', 'pelaku usaha'], umum: ['umum', 'masyarakat'] };
      return (sinonim[jp] || []).some((k) => t.includes(k));
    };
    const kandidat = semua.filter((w) => !w.myRegistration
      && ['dibuka', 'segera-ditutup'].includes(w.statusPendaftaran)
      && !['selesai', 'dibatalkan'].includes(w.status));
    const hasil = kandidat.map((w) => {
      let skor = 0;
      const alasan = [];
      if (w.tema && temaSkor[w.tema]) { skor += 5 * temaSkor[w.tema]; alasan.push(`Anda pernah mengikuti kegiatan kategori ${w.tema}`); }
      if (jenisSkor[w.jenis]) { skor += Math.min(2, jenisSkor[w.jenis]); if (!alasan.length) alasan.push(`Anda sering mengikuti ${w.jenis}`); }
      if (sasaranCocok(w.targetPeserta)) { skor += 2; alasan.push(`Sesuai untuk ${jenisPeserta}`); }
      if (w.remaining > 0) skor += 0.5;
      if (Number.isFinite(w.sisaHariMulai) && w.sisaHariMulai >= 0) skor += Math.max(0, 0.5 - w.sisaHariMulai / 60);
      return { ...w, skorRekomendasi: Math.round(skor * 10) / 10, alasanRekomendasi: alasan[0] || 'Pendaftaran masih dibuka' };
    });
    hasil.sort((a, b) => b.skorRekomendasi - a.skorRekomendasi || String(a.tanggalMulai).localeCompare(String(b.tanggalMulai)));
    return {
      dasar: { jenisPeserta, kategori: Object.keys(temaSkor) },
      items: hasil.slice(0, limit),
    };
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
    // Absensi yang masih terbuka padahal jam selesai sesi sudah lewat → langsung ditutup
    // (tidak menunggu scheduler, mis. server baru menyala)
    if (row.status_presensi === 'dibuka') {
      const { onlineAttendanceDeadline } = require('../../utils/format.util');
      const d = onlineAttendanceDeadline(row);
      if (d && new Date() >= d.batas) {
        await this.repository.update(row.id, { status_presensi: 'ditutup' });
        row.status_presensi = 'ditutup';
      }
    }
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
    const syarat = { totalSesi: workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list).length };
    const peserta = regs.map((r) => serializeParticipant(r, attsByReg[r.id] || [], row.nama, row.jenis, syarat));
    // Jawaban form pendaftaran kustom (Humas/Mitra/pimpinan)
    if (regs.length) {
      const form = parseForm(row.form_pendaftaran);
      const [answers] = await this.repository.db.query('SELECT * FROM registration_answers WHERE registration_id IN (?)', [regs.map((r) => r.id)]);
      peserta.forEach((p, i) => {
        const milik = answers.filter((a) => a.registration_id === regs[i].id);
        p.jawaban = urutkanJawaban(milik, form).map((a) => tampilJawaban(a, form));
        p.formBelumLengkap = form.length > 0 && wajibBelumDijawab(form, milik).length > 0;
      });
    }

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

    // Anti fake GPS: jumlah percobaan presensi yang ditolak karena lokasi palsu, per peserta
    if (regs.length) {
      const [palsu] = await this.repository.db.query(
        `SELECT user_id, COUNT(*) AS n, MAX(created_at) AS terakhir FROM audit_logs
          WHERE action = 'attendance.fake_gps' AND entity = 'workshop' AND entity_id = ? GROUP BY user_id`, [row.id]);
      const peta = new Map(palsu.map((x) => [x.user_id, { n: Number(x.n), terakhir: x.terakhir }]));
      peserta.forEach((p) => {
        const f = peta.get(p.userId);
        p.percobaanLokasiPalsu = f ? f.n : 0;
        p.lokasiPalsuTerakhir = f ? formatWaktuPresensi(f.terakhir) : null;
      });
      workshop.percobaanLokasiPalsu = palsu.reduce((t, x) => t + Number(x.n), 0);
    }
    workshop.peserta = peserta;
    workshop.presensi = presensi;
    workshop.rekap = {
      totalPendaftar: workshop.pendaftar,
      pesertaHadir: workshop.hadir,
      belumAbsen: workshop.belumAbsen,
      menungguVerifikasi: workshop.menungguVerifikasi,
      ditolak: workshop.ditolak,
      persentaseHadir: workshop.pendaftar ? Math.round((workshop.hadir / workshop.pendaftar) * 100) : 0,
    };
    return workshop;
  }

  async myRegistrations(userId) {
    const { regs, atts } = await this.repository.registrationsOfUser(userId);
    const byReg = {};
    atts.forEach((a) => { (byReg[a.registration_id] = byReg[a.registration_id] || []).push(a); });
    const out = regs.map((r) => serializeMyRegistration(r, byReg[r.id] || []));
    return this.lengkapiPendaftaran(out, regs);
  }

  /**
   * Tambahkan jawaban form pendaftaran ke daftar pendaftaran (milik peserta).
   *   formBelumLengkap = ada pertanyaan wajib yang belum dijawab
   */
  async lengkapiPendaftaran(list, regs) {
    const ids = regs.map((r) => r.id);
    if (!ids.length) return list;
    const db = this.repository.db;
    const [answers] = await db.query('SELECT * FROM registration_answers WHERE registration_id IN (?)', [ids]);
    const [forms] = await db.query('SELECT id, form_pendaftaran FROM workshops WHERE id IN (?)', [[...new Set(regs.map((r) => r.workshop_id))]]);
    const formOf = Object.fromEntries(forms.map((f) => [f.id, parseForm(f.form_pendaftaran)]));
    return list.map((item, i) => {
      const reg = regs[i];
      const form = formOf[reg.workshop_id] || [];
      const milik = answers.filter((a) => a.registration_id === reg.id);
      return {
        ...item,
        jawaban: urutkanJawaban(milik, form).map((a) => tampilJawaban(a, form)),
        formBelumLengkap: reg.status === 'terdaftar' && wajibBelumDijawab(form, milik).length > 0,
      };
    });
  }

  /** Kalender kegiatan Humas/Mitra: { dari, sampai, kegiatan: [sesi…] } — rentang maks 62 hari */
  async kalender(user, query = {}) {
    const tgl = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
    const dari = tgl(query.dari);
    const sampai = tgl(query.sampai);
    if (!dari || !sampai) throw badRequest('Parameter dari & sampai (YYYY-MM-DD) wajib diisi');
    if (sampai < dari) throw badRequest('Tanggal sampai tidak boleh sebelum tanggal dari');
    if ((Date.parse(sampai) - Date.parse(dari)) / 86400000 > 62) throw badRequest('Rentang kalender maksimal 62 hari');
    const { kalenderKegiatan } = require('../../services/jadwalRuangan.service');
    return { dari, sampai, kegiatan: await kalenderKegiatan({ dari, sampai, user }) };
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
    // Multi-sesi: jam & judul per sesi (opsional, per hari pelaksanaan)
    if (body.jadwalSesi !== undefined) data.jadwal_sesi = normalisasiJadwalSesi(body.jadwalSesi);
    if (body.formPendaftaran !== undefined) data.form_pendaftaran = normalisasiForm(body.formPendaftaran);
    // Mode uji: presensi offline tanpa validasi radius lokasi
    if (body.abaikanLokasi !== undefined) data.abaikan_lokasi = body.abaikanLokasi ? 1 : 0;
    return data;
  }

  /**
   * Nama kegiatan harus unik di antara kegiatan yang MASIH AKTIF (belum selesai / dibatalkan /
   * ditolak / diarsipkan). Huruf besar-kecil & spasi berlebih diabaikan. Kegiatan lama yang sudah
   * selesai boleh dipakai ulang namanya (mis. acara tahunan).
   */
  async pastikanNamaUnik(nama, user, kecualiId = null) {
    const bersih = String(nama || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!bersih) return;
    const params = [bersih];
    let sql = `SELECT id, nama, status, tanggal_mulai FROM workshops
                WHERE LOWER(TRIM(nama)) = ? AND status NOT IN ('selesai', 'dibatalkan', 'ditolak') AND diarsipkan_at IS NULL`;
    if (kecualiId) { sql += ' AND id <> ?'; params.push(kecualiId); }
    const [[ada]] = await this.repository.db.query(`${sql} ORDER BY id LIMIT 1`, params);
    if (!ada) return;
    // Detail kegiatan lain hanya ditunjukkan ke Humas (draf instansi lain tidak dibocorkan ke mitra)
    const info = user?.role === 'humas' ? ` (status ${ada.status}, mulai ${toISODate(ada.tanggal_mulai)})` : '';
    throw conflict(
      `Nama kegiatan "${String(nama).trim()}" sudah dipakai kegiatan lain yang masih aktif${info}. Gunakan nama yang berbeda, mis. tambahkan angkatan, batch, atau tahun.`,
      [{ field: 'nama', ...(user?.role === 'humas' ? { workshopId: ada.id } : {}) }]);
  }

  /**
   * Cegah kegiatan ganda: pembuat yang sama mengirim kegiatan berjudul & bertanggal sama dalam
   * 10 menit terakhir (mis. menekan Simpan ulang karena mengira penyimpanan pertama gagal).
   * Mode/ruangan sengaja tidak dibandingkan — percobaan ulang sering mengganti mode agar lolos bentrok.
   */
  async tolakKegiatanGanda(data, user) {
    const [[ada]] = await this.repository.db.query(
      `SELECT id, slug, nama, status FROM workshops
        WHERE created_by = ? AND nama = ? AND tanggal_mulai = ?
          AND created_at >= (NOW() - INTERVAL 10 MINUTE)
        ORDER BY id DESC LIMIT 1`,
      [user.id, data.nama, data.tanggal_mulai]);
    if (ada) {
      throw conflict(
        `Kegiatan "${ada.nama}" dengan tanggal yang sama baru saja Anda simpan. Periksa daftar kegiatan — tidak perlu membuatnya lagi.`,
        [{ field: 'duplikat', workshopId: ada.id, slug: ada.slug, status: ada.status }]);
    }
  }

  /**
   * Kegiatan sudah tersimpan: langkah lanjutan (notifikasi, audit, memuat detail) tidak boleh
   * membuat permintaan dianggap gagal — itu yang memicu pengguna menyimpan ulang & kegiatan ganda.
   */
  async hasilBuat(id, data, user) {
    try {
      return await this.detail(id, user);
    } catch (err) {
      console.error(`[workshops] Kegiatan #${id} tersimpan, tetapi detail gagal dimuat:`, err.message);
      return { id, slug: data.slug, nama: data.nama, title: data.nama, status: data.status, mode: data.mode, detailTertunda: true };
    }
  }

  /** Jalankan efek samping setelah kegiatan tersimpan tanpa menggagalkan permintaan */
  static async aman(label, fn) {
    try { await fn(); } catch (err) { console.error(`[workshops] ${label} gagal:`, err.message); }
  }

  async create(body, user) {
    if (user.role === 'mitra') return this.createByMitra(body, user);
    const data = await this.toColumns(body);
    if (!data.nama) throw badRequest('Judul kegiatan wajib diisi');
    if (!data.tanggal_mulai) throw badRequest('Tanggal mulai wajib diisi');
    if (String(data.tanggal_mulai) < todayWIB()) throw badRequest('Tanggal mulai kegiatan tidak boleh tanggal yang sudah lewat');
    pastikanJadwalBelumLewat(null, data);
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
    await this.tolakKegiatanGanda(data, user);
    await this.pastikanNamaUnik(data.nama, user);
    await this.pastikanRuanganTersedia(data);
    const id = await this.repository.create(data);
    await WorkshopsService.aman('audit', () => require('../../services/audit.service').audit({ action: 'workshop.create', entity: 'workshop', entityId: id, user, description: `Membuat kegiatan "${data.nama}" (status ${data.status})` }));
    if (data.partner_id) {
      await WorkshopsService.aman('notifikasi mitra', () => this.notifyPartners({ partner_id: data.partner_id, partner2_id: data.partner2_id }, {
        judul: 'Draf Kegiatan Baru dari Humas',
        deskripsi: `${data.nama} — lengkapi detail kegiatan lalu setujui untuk diajukan ke Humas`,
        link: `/mitra/kegiatan-kerja-sama/${id}`,
      }));
    }
    return this.hasilBuat(id, data, user);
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
    pastikanJadwalBelumLewat(null, data);
    let slug = slugify(data.nama);
    let i = 2;
    while (await this.repository.slugExists(slug)) slug = `${slugify(data.nama)}-${i++}`;
    const kolaborasiMitra = Boolean(data.partner2_id);
    // Kolaborasi hanya dengan UNAND (tanpa mitra kedua) atau mitra fakultas
    if (kolaborasiMitra) {
      const [[p2]] = await this.repository.db.query('SELECT jenis FROM partners WHERE id = ?', [data.partner2_id]);
      if (!p2 || p2.jenis !== 'Fakultas') throw unprocessable('Kegiatan dari mitra hanya dapat dikolaborasikan dengan UNAND atau mitra fakultas.');
    }
    Object.assign(data, {
      slug, created_by: user.id, sumber: 'Mitra', partner_id: saya.id, penyelenggara: saya.nama,
      setuju_mitra1_at: new Date(), setuju_mitra1_by: user.id,
      status: kolaborasiMitra ? 'draft' : 'diajukan',
      diajukan_humas_at: kolaborasiMitra ? null : new Date(),
    });
    await this.tolakKegiatanGanda(data, user);
    await this.pastikanNamaUnik(data.nama, user);
    await this.pastikanRuanganTersedia(data);
    const id = await this.repository.create(data);
    const notifier = require('../../services/notifier.service');
    await WorkshopsService.aman('notifikasi pengajuan', () => (kolaborasiMitra
      ? notifier.notify({ roleCode: 'mitra', partnerId: data.partner2_id }, {
        judul: 'Ajakan Kolaborasi Kegiatan',
        deskripsi: `${saya.nama} mengajak instansi Anda menyelenggarakan "${data.nama}" — tinjau, edit bila perlu, lalu klik Buat Kegiatan`,
        link: `/mitra/kegiatan-kerja-sama/${id}`,
      })
      : notifier.notify({ roleCode: 'humas' }, {
        judul: 'Pengajuan Kegiatan dari Mitra',
        deskripsi: `${saya.nama} mengajukan "${data.nama}" bersama UNAND — tinjau lalu terima atau tolak`,
        link: `/humas/kelola-kegiatan/${id}`,
      })));
    const { audit } = require('../../services/audit.service');
    await WorkshopsService.aman('audit', () => audit({ action: 'workshop.create_by_partner', entity: 'workshop', entityId: id,
      description: `${saya.nama} membuat kegiatan "${data.nama}" ${kolaborasiMitra ? 'bersama mitra lain (menunggu tinjauan mitra kedua)' : 'bersama UNAND (diajukan ke Humas)'}` }));
    return this.hasilBuat(id, data, user);
  }

  /**
   * Absensi dibuka / ditutup Humas → kabari mitra penyelenggara (bisa melihat absensi & mencatat
   * hadir manual) dan peserta terdaftar (scan QR / isi kode).
   */
  /**
   * Link pertemuan baru / diganti saat sudah masuk masa dibagikan (H-1 s.d. selesai) → peserta terdaftar
   * diberi tahu (lonceng + email + push mobile). Sebelum H-1, link dibagikan lewat pengingat H-1.
   */
  async notifyLinkMeeting(row, urlBaru, urlLama = row.meeting_url) {
    const url = String(urlBaru || '').trim();
    if (!url || url === String(urlLama || '').trim() || row.mode !== 'online') return 0;
    if (['selesai', 'dibatalkan', 'draft', 'diajukan', 'ditolak'].includes(row.status)) return 0;
    const from = meetingAvailableFrom(row);
    if (!from || todayWIB() < from) return 0;
    const [regs] = await this.repository.db.query("SELECT user_id FROM registrations WHERE workshop_id = ? AND status = 'terdaftar'", [row.id]);
    const notifier = require('../../services/notifier.service');
    for (const r of regs) {
      await notifier.notify({ userId: r.user_id }, {
        judul: urlLama ? 'Link Pertemuan Diperbarui' : 'Link Pertemuan Tersedia',
        deskripsi: `${row.nama} — buka link pertemuan dari halaman detail kegiatan`,
        link: `/peserta/workshop/${row.slug}`,
      });
    }
    return regs.length;
  }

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
    const [regs] = await this.repository.db.query("SELECT user_id FROM registrations WHERE workshop_id = ? AND status IN ('terdaftar', 'selesai')", [row.id]);
    for (const r of regs) {
      await notifier.notify({ userId: r.user_id }, {
        judul: 'Absensi sudah dibuka',
        deskripsi: `${row.nama} — ${row.mode === 'online' ? 'kegiatan selesai, isi absensi dengan mengunggah bukti kehadiran (mis. tangkapan layar Zoom/Meet)' : 'scan QR presensi di lokasi kegiatan'}`,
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
    const [regs] = await this.repository.db.query("SELECT user_id FROM registrations WHERE workshop_id = ? AND status = 'terdaftar'", [row.id]);
    for (const r of regs) {
      await notifier.notify({ userId: r.user_id }, {
        judul: 'Kegiatan Dibatalkan', deskripsi: `${row.nama} dibatalkan oleh panitia. Mohon maaf atas ketidaknyamanannya.`, link: `/peserta/workshop/${row.slug}`,
      });
    }
    if (row.partner_id) {
      await this.notifyPartners(row, { judul: 'Kegiatan Dibatalkan', deskripsi: `${row.nama} dibatalkan oleh ${user.role === 'humas' ? 'Humas' : 'penyelenggara'}`, link: `/mitra/kegiatan-kerja-sama/${row.id}` });
    }
    const { audit } = require('../../services/audit.service');
    await audit({ action: 'workshop.cancel', entity: 'workshop', entityId: row.id, description: `Kegiatan "${row.nama}" dibatalkan (${regs.length} peserta diberi tahu)` });
  }

  /**
   * Detail penting kegiatan berubah (judul, jadwal, tempat, mode, pemateri) → peserta terdaftar
   * diberi tahu apa saja yang berubah. Notifikasi membuka halaman detail kegiatan tersebut.
   */
  async notifyPerubahanPeserta(row, data, perubahan) {
    if (!['publik', 'berlangsung'].includes(data.status || row.status)) return 0;
    const { formatTanggal } = require('../../utils/format.util');
    const PENTING = ['nama', 'tanggal_mulai', 'tanggal_selesai', 'tanggal_list', 'waktu_mulai', 'waktu_selesai', 'location_id', 'tempat', 'mode', 'pemateri'];
    const tampil = (p) => {
      if (p.field === 'location_id') return 'Lokasi kegiatan dipindahkan';
      if (p.field === 'mode') return `Pelaksanaan menjadi ${p.ke === 'online' ? 'online' : 'tatap muka'}`;
      const f = (v) => (v && ['tanggal_mulai', 'tanggal_selesai'].includes(p.field) ? formatTanggal(v) : v) || '-';
      return `${p.label}: ${f(p.dari)} → ${f(p.ke)}`;
    };
    const baris = perubahan.filter((p) => PENTING.includes(p.field)).map(tampil);
    const normal = (v) => { try { return JSON.stringify(typeof v === 'string' ? JSON.parse(v) : (v || null)); } catch { return String(v); } };
    const jadwalBerubah = data.jadwal_sesi !== undefined && normal(data.jadwal_sesi) !== normal(row.jadwal_sesi);
    if (jadwalBerubah && !baris.some((b) => b.startsWith('Jam'))) baris.push('Jadwal sesi diperbarui');
    if (!baris.length) return 0;
    const notifier = require('../../services/notifier.service');
    const [regs] = await this.repository.db.query("SELECT user_id FROM registrations WHERE workshop_id = ? AND status = 'terdaftar'", [row.id]);
    const nama = data.nama || row.nama;
    for (const r of regs) {
      await notifier.notify({ userId: r.user_id }, {
        judul: `Perubahan kegiatan: ${nama}`,
        deskripsi: `${baris.slice(0, 4).join('; ')}${baris.length > 4 ? `; +${baris.length - 4} perubahan lain` : ''}. Cek detail terbaru.`,
        link: `/peserta/workshop/${row.slug}`,
      });
    }
    return regs.length;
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
    if (body.statusPresensi !== undefined && body.statusPresensi !== row.status_presensi) {
      const { bolehKelolaAbsensi, ALASAN_KELOLA_ABSENSI } = require('../../utils/partner.util');
      if (!bolehKelolaAbsensi(row, user)) throw forbidden(ALASAN_KELOLA_ABSENSI);
    }
    // Kegiatan yang sudah dipublikasikan tidak dikembalikan menjadi draf (peserta sudah dapat mendaftar)
    if (body.status === 'draft' && ['publik', 'berlangsung', 'selesai'].includes(row.status)) {
      throw unprocessable('Kegiatan yang sudah dipublikasikan tidak dapat dikembalikan menjadi draf');
    }
    if (user.role === 'mitra') {
      if (kunci.some((k) => KUNCI_MITRA.includes(k))) throw forbidden('Mitra penyelenggara kegiatan hanya dapat diatur oleh Humas');
      if (row.status === 'ditolak') throw unprocessable('Kegiatan ini ditolak Humas dan tidak dapat diubah');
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
      // Kegiatan mitra bersama UNAND: Humas juga dapat menyatakan berlangsung / selesai
      // (kolaborasi dua mitra dikelola mitra sendiri)
      if (['berlangsung', 'selesai'].includes(body.status)) {
        if (!row.partner2_id && ['publik', 'berlangsung'].includes(row.status)) return;
        throw unprocessable(row.partner2_id
          ? 'Kegiatan kolaborasi dua mitra dinyatakan selesai oleh mitra penyelenggara'
          : 'Hanya kegiatan yang sudah dipublikasikan yang dapat ditandai berlangsung atau selesai');
      }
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
    // Kegiatan yang sudah selesai dikunci: data menjadi arsip resmi (LPJ, sertifikat)
    // Pengecualian: penyelenggara (Humas/Mitra) menutup / membuka lagi absensi kegiatan ONLINE yang sudah selesai
    const hanyaAbsensiOnline = row.status === 'selesai' && row.mode === 'online'
      && kunciTerisi(body).every((k) => k === 'statusPresensi') && body.statusPresensi !== undefined;
    if (hanyaAbsensiOnline) {
      if (!['dibuka', 'ditutup'].includes(body.statusPresensi)) throw badRequest('Status absensi tidak valid');
      const { bolehKelolaAbsensi, ALASAN_KELOLA_ABSENSI } = require('../../utils/partner.util');
      if (body.statusPresensi !== row.status_presensi && !bolehKelolaAbsensi(row, user)) throw forbidden(ALASAN_KELOLA_ABSENSI);
      if (body.statusPresensi !== row.status_presensi) {
        await this.repository.update(row.id, { status_presensi: body.statusPresensi });
        const { audit } = require('../../services/audit.service');
        await audit({ action: 'workshop.update', entity: 'workshop', entityId: row.id, user, description: `${body.statusPresensi === 'dibuka' ? 'Membuka' : 'Menutup'} absensi online "${row.nama}"` });
        await this.notifyPresensi(row, body.statusPresensi);
      }
      return this.detail(row.id, user);
    }
    if (row.status === 'selesai') throw unprocessable('Kegiatan yang sudah selesai tidak dapat diubah.');
    this.guardUpdate(row, body, user);
    if (row.mode === 'online' && body.statusPresensi === 'dibuka' && row.status_presensi !== 'dibuka') {
      throw unprocessable('Absensi kegiatan online dibuka otomatis setelah kegiatan dinyatakan selesai.');
    }
    // Absensi hanya dapat dibuka saat jadwal kegiatan sedang berlangsung (hari pelaksanaan,
    // 30 menit sebelum jam mulai s.d. jam selesai); kegiatan selesai/dibatalkan tidak dapat dibuka lagi
    if (body.statusPresensi === 'dibuka' && row.status_presensi !== 'dibuka') {
      if (['selesai', 'dibatalkan'].includes(row.status)) {
        throw unprocessable('Jadwal pelaksanaan kegiatan sudah lewat, sehingga absensi tidak dapat dibuka lagi.');
      }
      const { attendanceOpenWindow } = require('../../utils/format.util');
      const jendela = attendanceOpenWindow(row);
      if (!jendela.boleh) throw unprocessable(jendela.alasan);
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
    // Kegiatan online dinyatakan selesai → peserta mengisi absensi (form unggah bukti) per sesi
    if (data.status === 'selesai' && row.status !== 'selesai') data.status_presensi = (data.mode || row.mode) === 'online' ? 'dibuka' : 'ditutup';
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
    const gantiNama = data.nama !== undefined && String(data.nama).replace(/\s+/g, ' ').trim().toLowerCase() !== String(row.nama || '').replace(/\s+/g, ' ').trim().toLowerCase();
    // Kegiatan selesai/dibatalkan/ditolak yang diaktifkan lagi: namanya diperiksa ulang;
    // yang dibatalkan/ditolak (tidak memesan ruangan) juga diperiksa ulang ruangannya
    const nonaktif = ['selesai', 'dibatalkan', 'ditolak'];
    const aktifLagi = data.status !== undefined && nonaktif.includes(row.status) && !nonaktif.includes(data.status);
    const pesanRuangLagi = aktifLagi && row.status !== 'selesai';
    if (gantiNama || aktifLagi) await this.pastikanNamaUnik(data.nama ?? row.nama, user, row.id);
    if (pesanRuangLagi) await this.pastikanRuanganTersedia({ ...row, ...data }, row.id);
    else if (['location_id', 'mode', 'tanggal_mulai', 'tanggal_selesai', 'tanggal_list', 'jadwal_sesi', 'waktu_mulai', 'waktu_selesai'].some((k) => data[k] !== undefined)) {
      if (data.status !== 'dibatalkan') pastikanJadwalBelumLewat(row, { ...row, ...data });
      await this.pastikanRuanganTersedia({ ...row, ...data }, row.id);
    }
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
    if (perubahan.length && data.status !== 'dibatalkan') await this.notifyPerubahanPeserta(row, data, perubahan);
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
    if (data.meeting_url !== undefined) await this.notifyLinkMeeting({ ...row, ...data }, data.meeting_url, row.meeting_url);
    if (data.status_presensi && data.status_presensi !== row.status_presensi) {
      if (data.status_presensi === 'dibuka' && (data.mode || row.mode) !== 'online') await this.ensureAttendanceCode(row.id, user);
      await this.notifyPresensi(row, data.status_presensi);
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
      `SELECT id, nama, status, status_pendaftaran, pembukaan, penutupan, tanggal_mulai, tanggal_selesai, tanggal_list, jadwal_sesi, waktu_mulai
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
    const { jadwalSesi } = require('../../utils/format.util');
    const [rows] = await this.repository.db.query(
      `SELECT id, nama, slug, mode, status, tanggal_mulai, tanggal_selesai, tanggal_list, jadwal_sesi, waktu_mulai, waktu_selesai, partner_id, partner2_id
         FROM workshops WHERE status IN ('publik', 'berlangsung') AND tanggal_mulai <= ?`,
      [new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10)]
    );
    const selesai = [];
    const mulai = [];
    for (const r of rows) {
      // Jam per sesi: mulai sesi pertama & selesai sesi terakhir (multi-sesi)
      const sesi = jadwalSesi(r);
      if (!sesi.length) continue;
      const awal = new Date(`${sesi[0].tanggal}T${sesi[0].mulai || '00:00'}:00+07:00`);
      // Selesai tepat pada jam selesai sesi terakhir yang tampil di jadwal
      const akhir = new Date(`${sesi[sesi.length - 1].tanggal}T${sesi[sesi.length - 1].selesai || '23:59'}:00+07:00`);
      if (now >= akhir) selesai.push(r);
      else if (r.status === 'publik' && now >= awal) mulai.push(r);
    }
    for (const r of mulai) await this.repository.update(r.id, { status: 'berlangsung' });
    for (const r of selesai) {
      // Online: absensi (form unggah bukti) dibuka saat kegiatan selesai; offline: ditutup
      await this.repository.update(r.id, { status: 'selesai', status_presensi: r.mode === 'online' ? 'dibuka' : 'ditutup' });
      if (r.mode === 'online') await this.notifyPresensi(r, 'dibuka');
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
      `SELECT id, nama, slug, mode, status, status_presensi, tanggal_mulai, tanggal_selesai, tanggal_list, jadwal_sesi, waktu_mulai, waktu_selesai, partner_id, partner2_id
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
   * Laporan pertanggungjawaban kegiatan (PDF): informasi kegiatan, ringkasan peserta, kehadiran per hari,
   * hasil evaluasi, status sertifikat, dan lampiran daftar peserta. Humas: semua; mitra: kegiatannya.
   */
  async laporanPdf(id, user) {
    const { workshopDays, formatTanggal, formatTanggalJam } = require('../../utils/format.util');
    const { buildLaporanKegiatanPdf, posterBuffer } = require('../../services/laporanKegiatanPdf.service');
    const w = await this.detail(id, user);
    const row = await this.getRow(id, user);
    if (STATUS_BELUM_PUBLIK.includes(row.status)) throw unprocessable('Laporan tersedia setelah kegiatan dipublikasikan');
    const db = this.repository.db;

    const aktif = (w.peserta || []).filter((p) => ['terdaftar', 'selesai'].includes(p.registrationStatus));
    const hari = workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list);
    const statusHari = (p, d) => (p.presensiHarian.find((a) => a.tanggal === d) || {}).status || 'belum';
    const perHari = hari.map((d, i) => {
      const st = aktif.map((p) => statusHari(p, d));
      const n = (k) => st.filter((x) => x === k).length;
      return {
        tanggal: d, label: `${hari.length > 1 ? `Hari ${i + 1} - ` : ''}${formatTanggal(d)}`,
        hadir: n('hadir'), menunggu: n('pending'), ditolak: n('ditolak'), absen: n('tidak-hadir') + n('belum'),
        persen: aktif.length ? Math.round((n('hadir') / aktif.length) * 100) : 0,
      };
    });

    const [certs] = await db.query('SELECT user_id, nomor, diunduh_at FROM certificates WHERE workshop_id = ?', [row.id]);
    const nomorOf = Object.fromEntries(certs.map((c) => [c.user_id, c.nomor]));
    const LABEL_HADIR = { 'hadir-valid': 'Hadir', 'menunggu-verifikasi': 'Menunggu verifikasi', ditolak: 'Ditolak', 'tidak-hadir': 'Tidak hadir', 'belum-hadir': 'Belum hadir' };
    const peserta = aktif
      .map((p) => ({
        nama: p.nama, jenis: p.jenis, hariHadir: hari.filter((d) => statusHari(p, d) === 'hadir').length,
        statusAkhir: LABEL_HADIR[p.statusKehadiran] || p.statusKehadiran || '-', nomorSertifikat: nomorOf[p.userId] || '-',
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

    const semuaReg = w.peserta || [];
    const ringkas = {
      pendaftar: aktif.length,
      hadir: aktif.filter((p) => p.statusKehadiran === 'hadir-valid').length,
      batal: semuaReg.filter((p) => p.registrationStatus === 'dibatalkan').length,
      menunggu: aktif.filter((p) => p.statusKehadiran === 'menunggu-verifikasi').length,
    };
    ringkas.persen = ringkas.pendaftar ? Math.round((ringkas.hadir / ringkas.pendaftar) * 100) : 0;

    const [[ev]] = await db.query(
      'SELECT COUNT(*) AS jumlah, AVG(rating) AS rata, AVG(rating_pemateri) AS rata_pemateri FROM workshop_reviews WHERE workshop_id = ?', [row.id]
    );
    const [sebaran] = await db.query('SELECT rating, COUNT(*) AS n FROM workshop_reviews WHERE workshop_id = ? GROUP BY rating', [row.id]);
    const [komentar] = await db.query(
      "SELECT komentar, rating FROM workshop_reviews WHERE workshop_id = ? AND komentar IS NOT NULL AND TRIM(komentar) <> '' ORDER BY updated_at DESC LIMIT 10", [row.id]
    );
    const bulat = (x) => (x === null || x === undefined ? null : Math.round(Number(x) * 10) / 10);

    const [[sub]] = await db.query(
      `SELECT s.*, t.nama AS template_nama FROM certificate_submissions s
         LEFT JOIN certificate_templates t ON t.id = s.template_id WHERE s.workshop_id = ?`, [row.id]
    );
    const LABEL_SUB = {
      draf: 'Belum diajukan', 'ditolak-sekretariat': 'Ditolak Sekretariat (perlu perbaikan)', 'menunggu-mitra': 'Menunggu tanda tangan mitra',
      'menunggu-sekretariat': 'Diperiksa Sekretariat Rektor', 'menunggu-rektor': 'Menunggu tanda tangan Rektor',
      'siap-dikirim': 'Siap dikirim ke peserta', diterbitkan: 'Terbit & terkirim ke peserta',
    };
    const jam = (v) => (v ? formatTanggalJam(v, ' WIB') : 'Belum');
    const sertifikat = {
      status: sub ? LABEL_SUB[sub.status] || sub.status : 'Belum ada pengajuan sertifikat',
      template: sub ? (sub.template_nama || 'Desain bawaan') : '-',
      diajukan: sub?.tanggal_pengajuan ? jam(sub.tanggal_pengajuan) : '-',
      ...(sub && sub.perlu_mitra ? { ttdMitra: jam(sub.mitra_signed_at) } : {}),
      ...(sub && sub.perlu_rektor ? { ttdRektor: jam(sub.rektor_signed_at) } : {}),
      dikirim: sub?.dikirim_at ? jam(sub.dikirim_at) : (sub?.status === 'diterbitkan' ? 'Sudah' : 'Belum'),
      terbit: certs.length,
      diunduh: certs.filter((c) => c.diunduh_at).length,
    };
    const [[{ n: pengumuman }]] = await db.query('SELECT COUNT(*) AS n FROM workshop_announcements WHERE workshop_id = ?', [row.id]);
    const STATUS_LABEL = { publik: 'Dipublikasikan', berlangsung: 'Sedang berlangsung', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };

    const buffer = await buildLaporanKegiatanPdf({
      w, hari, perHari, peserta, ringkas, sertifikat,
      statusLabel: STATUS_LABEL[row.status] || row.status,
      poster: posterBuffer(row.poster),
      evaluasi: {
        jumlah: Number(ev.jumlah), rataKegiatan: bulat(ev.rata), rataPemateri: bulat(ev.rata_pemateri),
        sebaran: Object.fromEntries(sebaran.map((x) => [x.rating, Number(x.n)])), komentar,
      },
      pengumuman: Number(pengumuman),
      dokumentasi: (await db.query('SELECT file_path, keterangan FROM workshop_photos WHERE workshop_id = ? ORDER BY created_at, id', [row.id]))[0]
        .map((f) => ({ buffer: posterBuffer(f.file_path), keterangan: f.keterangan || '' })),
      dibuatOleh: user.nama || null,
      dibuatPada: formatTanggalJam(new Date(), ' WIB'),
      tanggalCetak: formatTanggal(new Date()),
    });
    const { audit } = require('../../services/audit.service');
    await audit({ action: 'workshop.report_pdf', entity: 'workshop', entityId: row.id, user, description: `Mengunduh laporan kegiatan "${row.nama}" (PDF)` });
    const aman = String(row.nama).normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80) || row.id;
    return { buffer, filename: `LPJ_Kegiatan_${aman}.pdf` };
  }

  // ── Dokumentasi kegiatan (foto untuk LPJ)
  static get MAKS_FOTO() { return 30; }

  async dokumentasi(id, user) {
    const row = await this.getRow(id, user);
    const [rows] = await this.repository.db.query(
      `SELECT p.id, p.file_path, p.keterangan, p.created_at, p.uploaded_by, u.nama AS pengunggah FROM workshop_photos p
         LEFT JOIN users u ON u.id = p.uploaded_by WHERE p.workshop_id = ? ORDER BY p.created_at, p.id`, [row.id]
    );
    return rows.map((r) => ({
      id: r.id, url: storage.publicUrl(r.file_path), keterangan: r.keterangan || '', pengunggah: r.pengunggah || null,
      diunggahPada: toISOStringWIB(r.created_at),
      // Humas dapat menghapus semua foto; mitra hanya foto unggahannya sendiri
      bisaHapus: user.role !== 'mitra' || r.uploaded_by === user.id,
    }));
  }

  async tambahDokumentasi(id, body, user) {
    const row = await this.getRow(id, user);
    if (STATUS_BELUM_PUBLIK.includes(row.status) || row.status === 'dibatalkan') throw unprocessable('Dokumentasi dapat diunggah setelah kegiatan dipublikasikan');
    const parsed = storage.parseDataUrl(body?.foto);
    if (!parsed || !['image/jpeg', 'image/jpg', 'image/png'].includes(parsed.mime)) throw badRequest('Foto harus berupa gambar JPG atau PNG');
    if (parsed.buffer.length > 5 * 1024 * 1024) throw badRequest('Ukuran foto maksimal 5 MB');
    const [[{ n }]] = await this.repository.db.query('SELECT COUNT(*) AS n FROM workshop_photos WHERE workshop_id = ?', [row.id]);
    if (Number(n) >= WorkshopsService.MAKS_FOTO) throw unprocessable(`Maksimal ${WorkshopsService.MAKS_FOTO} foto dokumentasi per kegiatan`);
    const filePath = storage.saveDataUrl(body.foto, 'dokumentasi');
    const keterangan = String(body.keterangan || '').trim().slice(0, 200) || null;
    await this.repository.db.query('INSERT INTO workshop_photos SET ?', [{ workshop_id: row.id, file_path: filePath, keterangan, uploaded_by: user.id }]);
    const { audit } = require('../../services/audit.service');
    await audit({ action: 'workshop.photo_add', entity: 'workshop', entityId: row.id, user, description: `Mengunggah foto dokumentasi "${row.nama}"` });
    return this.dokumentasi(row.id, user);
  }

  async hapusDokumentasi(id, fotoId, user) {
    const row = await this.getRow(id, user);
    const [[foto]] = await this.repository.db.query('SELECT * FROM workshop_photos WHERE id = ? AND workshop_id = ?', [Number(fotoId), row.id]);
    if (!foto) throw notFound('Foto dokumentasi tidak ditemukan');
    // Mitra hanya dapat menghapus foto yang diunggahnya sendiri; Humas semua
    if (user.role === 'mitra' && foto.uploaded_by !== user.id) throw forbidden('Foto ini diunggah pihak lain');
    await this.repository.db.query('DELETE FROM workshop_photos WHERE id = ?', [foto.id]);
    try { storage.removeFile(foto.file_path); } catch { /* berkas sudah tidak ada */ }
    return this.dokumentasi(row.id, user);
  }

  /** Humas atau Mitra penyelenggara mengubah link pertemuan online (Zoom/Meet) */
  async updateMeetingLink(id, meetingUrl, user) {
    const row = await this.getRow(id, user);
    if (row.mode !== 'online') throw unprocessable('Link pertemuan hanya untuk kegiatan online');
    if (row.status === 'selesai') throw unprocessable('Kegiatan yang sudah selesai tidak dapat diubah.');
    const url = String(meetingUrl || '').trim();
    if (url && !/^https?:\/\//i.test(url)) throw badRequest('Link pertemuan harus diawali http:// atau https://');
    await this.repository.update(row.id, { meeting_url: url || null });
    const perubahanLink = bandingkanKolom(row, { meeting_url: url || null });
    if (perubahanLink.length) {
      const { audit } = require('../../services/audit.service');
      await audit({ action: 'workshop.update', entity: 'workshop', entityId: row.id, user, description: `Mengubah link pertemuan pada "${row.nama}"`, meta: { perubahan: perubahanLink } });
    }
    await this.notifyLinkMeeting(row, url);
    return this.detail(row.id, user);
  }

  /**
   * Hapus kegiatan secara permanen (Humas: semua kegiatan; Mitra: kegiatan instansinya sendiri).
   * Pendaftaran, presensi, dokumentasi, dan pengajuan sertifikat ikut terhapus (FK CASCADE).
   * Ditolak bila sertifikat sudah diterbitkan — sertifikat yang dipegang peserta harus tetap
   * dapat diverifikasi. Peserta terdaftar & pihak penyelenggara lain diberi tahu.
   */
  async remove(id, user) {
    const row = await this.getRow(id, user);
    const db = this.repository.db;
    const [[terbit]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM certificates WHERE workshop_id = ?) AS sertifikat,
              (SELECT COUNT(*) FROM certificate_submissions WHERE workshop_id = ? AND status IN ('siap-dikirim', 'diterbitkan')) AS pengajuan`,
      [row.id, row.id]
    );
    if (Number(terbit.sertifikat) > 0 || Number(terbit.pengajuan) > 0) {
      throw unprocessable('Sertifikat kegiatan ini sudah diterbitkan, sehingga kegiatan tidak dapat dihapus agar sertifikat peserta tetap dapat diverifikasi.');
    }
    const [regs] = await db.query("SELECT user_id FROM registrations WHERE workshop_id = ? AND status IN ('terdaftar', 'selesai')", [row.id]);
    const [fotos] = await db.query('SELECT file_path FROM workshop_photos WHERE workshop_id = ?', [row.id]);

    await this.repository.remove(row.id);

    for (const f of fotos) { try { storage.removeFile(f.file_path); } catch { /* berkas sudah tidak ada */ } }
    const notifier = require('../../services/notifier.service');
    const oleh = user.role === 'humas' ? 'Humas UNAND' : 'penyelenggara';
    // Kegiatan yang belum dipublikasikan belum terlihat peserta → tidak perlu pemberitahuan
    if (!STATUS_BELUM_PUBLIK.includes(row.status) && row.status !== 'dibatalkan') {
      for (const r of regs) {
        await notifier.notify({ userId: r.user_id }, {
          judul: 'Kegiatan Dihapus',
          deskripsi: `${row.nama} telah dihapus oleh ${oleh} dan tidak lagi diselenggarakan. Mohon maaf atas ketidaknyamanannya.`,
          link: '/peserta/workshop-saya',
        });
      }
    }
    // Pihak penyelenggara lain: mitra (bila dihapus Humas / mitra lain) & Humas (bila dihapus mitra)
    for (const pid of partnersOf(row)) {
      if (user.role === 'mitra' && Number(pid) === Number(user.partnerId)) continue;
      await notifier.notify({ roleCode: 'mitra', partnerId: pid }, {
        judul: 'Kegiatan Dihapus', deskripsi: `${row.nama} dihapus oleh ${oleh}`, link: '/mitra/kegiatan-kerja-sama',
      });
    }
    if (user.role === 'mitra') {
      await notifier.notify({ roleCode: 'humas' }, {
        judul: 'Kegiatan Dihapus Mitra', deskripsi: `${row.nama} dihapus oleh mitra penyelenggara`, link: '/humas/kelola-kegiatan',
      });
    }
    const { audit } = require('../../services/audit.service');
    await audit({ action: 'workshop.delete', entity: 'workshop', entityId: row.id, user,
      description: `Menghapus kegiatan "${row.nama}" (status ${row.status}, ${regs.length} peserta terdaftar diberi tahu)` });
  }

  /**
   * Arsipkan / pulihkan kegiatan (Humas: semua; Mitra: kegiatan instansinya).
   * Hanya kegiatan yang sudah selesai atau dibatalkan. Data & sertifikat peserta tidak berubah:
   * kegiatan hanya disembunyikan dari daftar kegiatan dan katalog.
   */
  async arsipkan(id, user, arsip = true) {
    const row = await this.getRow(id, user);
    if (arsip) {
      if (row.diarsipkan_at) throw unprocessable('Kegiatan ini sudah diarsipkan.');
      if (!['selesai', 'dibatalkan'].includes(row.status)) {
        throw unprocessable('Hanya kegiatan yang sudah selesai atau dibatalkan yang dapat diarsipkan.');
      }
      await this.repository.update(row.id, { diarsipkan_at: new Date(), diarsipkan_by: user.id });
    } else {
      if (!row.diarsipkan_at) throw unprocessable('Kegiatan ini tidak sedang diarsipkan.');
      await this.repository.update(row.id, { diarsipkan_at: null, diarsipkan_by: null });
    }
    const { audit } = require('../../services/audit.service');
    await audit({ action: arsip ? 'workshop.archive' : 'workshop.unarchive', entity: 'workshop', entityId: row.id, user,
      description: `${arsip ? 'Mengarsipkan' : 'Memulihkan dari arsip'} kegiatan "${row.nama}"` });
    return serializeWorkshop(await this.repository.findOne(row.id));
  }
}

module.exports = new WorkshopsService();
