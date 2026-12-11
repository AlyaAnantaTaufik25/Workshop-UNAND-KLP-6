const reportsRepository = require('./reports.repository');
const workshopsService = require('../workshops/workshops.service');
const { formatTanggal, toISODate } = require('../../utils/format.util');

/**
 * Business Logic Layer untuk modul reports (dashboard & laporan)
 */
class ReportsService {
  constructor() {
    this.repository = reportsRepository;
  }

  partnerOf(user) {
    return user.role === 'mitra' ? user.partnerId || -1 : null;
  }

  async summary(user) {
    const workshops = (await workshopsService.list(user)).filter((w) => !['draft', 'diajukan', 'ditolak'].includes(w.status));
    const counts = await this.repository.counts(this.partnerOf(user));
    const sum = (k) => workshops.reduce((a, w) => a + (w[k] || 0), 0);
    const totalPendaftar = sum('pendaftar');
    const pesertaHadir = sum('hadir');
    const byJenis = {};
    workshops.forEach((w) => { byJenis[w.jenis] = (byJenis[w.jenis] || 0) + 1; });
    return {
      totalKegiatan: workshops.length,
      kegiatanBerlangsung: workshops.filter((w) => w.status === 'berlangsung').length,
      kegiatanAkanDatang: workshops.filter((w) => w.status === 'publik').length,
      kegiatanSelesai: workshops.filter((w) => w.status === 'selesai').length,
      totalPendaftar,
      pesertaHadir,
      menungguVerifikasi: sum('menungguVerifikasi'),
      persentaseHadir: totalPendaftar ? Math.round((pesertaHadir / totalPendaftar) * 100) : 0,
      sertifikatTerbit: Number(counts.sertifikat_terbit),
      menungguTtd: Number(counts.menunggu_ttd),
      perJenis: Object.entries(byJenis).map(([jenis, jumlah]) => ({ jenis, jumlah })),
      kegiatanTerdekat: workshops
        .filter((w) => ['publik', 'berlangsung'].includes(w.status))
        .sort((a, b) => a.tanggalMulai.localeCompare(b.tanggalMulai))
        .slice(0, 5)
        .map((w) => ({ id: w.id, tanggal: w.tanggalMulai.slice(8), jenis: w.jenis, nama: w.nama, info: `${w.tanggal} · ${w.lokasi}` })),
    };
  }

  /**
   * Hal yang perlu ditindaklanjuti Humas di luar presensi & sertifikat:
   *  - menungguPersetujuan : kegiatan bermitra yang diajukan & menunggu persetujuan Humas
   *  - linkBelumAda        : kegiatan online ≤ 7 hari lagi yang belum punya link pertemuan
   *  - mitraTanpaAkun      : instansi mitra tanpa akun mitra aktif (tidak bisa jadi penyelenggara)
   *  - templateBelumDikirim: template Humas untuk kegiatan bermitra yang belum dikirim ke mitra
   *  - permintaanAktivasi  : akun nonaktif yang meminta diaktifkan kembali (7 hari terakhir)
   */
  async tugasHumas(user) {
    const { pool } = require('../../config/database');
    const semua = await workshopsService.list(user);
    const hari = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    const selisih = (tgl) => Math.round((Date.parse(`${tgl}T00:00:00Z`) - Date.parse(`${hari}T00:00:00Z`)) / 86400000);

    const menungguPersetujuan = semua
      .filter((w) => w.status === 'diajukan')
      .map((w) => ({ id: w.id, nama: w.nama, tanggal: w.tanggal, penyelenggara: w.penyelenggara }));
    const linkBelumAda = semua
      .filter((w) => w.mode === 'online' && !w.meetingUrl && ['draft', 'diajukan', 'publik', 'berlangsung'].includes(w.status)
        && w.tanggalMulai && selisih(w.tanggalMulai) >= 0 && selisih(w.tanggalMulai) <= 7)
      .sort((a, b) => a.tanggalMulai.localeCompare(b.tanggalMulai))
      .map((w) => ({ id: w.id, nama: w.nama, tanggal: w.tanggal, sisaHari: selisih(w.tanggalMulai) }));

    const [mitra] = await pool.query(
      `SELECT p.id, p.nama, p.jenis,
              (SELECT COUNT(*) FROM users u JOIN roles r ON r.id = u.role_id WHERE u.partner_id = p.id AND r.code = 'mitra') AS akun
         FROM partners p
        WHERE NOT EXISTS (SELECT 1 FROM users u JOIN roles r ON r.id = u.role_id
                           WHERE u.partner_id = p.id AND r.code = 'mitra' AND u.status = 'Aktif')
        ORDER BY p.nama`
    );
    const [template] = await pool.query(
      `SELECT t.id, t.nama, w.id AS workshop_id, w.nama AS kegiatan
         FROM certificate_templates t
         JOIN workshops w ON w.id = t.workshop_id
         LEFT JOIN certificate_submissions s ON s.workshop_id = w.id
        WHERE t.is_library = 0 AND t.partner_id IS NULL AND t.dikirim_mitra_at IS NULL
          AND w.partner_id IS NOT NULL AND w.status IN ('publik', 'berlangsung', 'selesai')
          AND (s.id IS NULL OR (s.status = 'menunggu-mitra' AND s.mitra_signed_at IS NULL))
          AND NOT EXISTS (SELECT 1 FROM certificate_templates t2 WHERE t2.workshop_id = w.id AND t2.dikirim_mitra_at IS NOT NULL)
        ORDER BY t.updated_at DESC`
    );
    const [aktivasi] = await pool.query(
      `SELECT u.id, u.nama, u.email, u.nim, MAX(a.created_at) AS diminta
         FROM audit_logs a JOIN users u ON u.id = a.entity_id
        WHERE a.action = 'auth.reactivation_request' AND a.created_at > NOW() - INTERVAL 7 DAY AND u.status <> 'Aktif'
        GROUP BY u.id, u.nama, u.email, u.nim ORDER BY diminta DESC`
    );
    // Keluhan pengguna yang belum ditangani (lencana menu Keluhan)
    const [keluhan] = await pool.query(
      "SELECT k.id, k.judul, k.created_at, u.nama FROM keluhan k JOIN users u ON u.id = k.user_id WHERE k.status = 'baru' ORDER BY k.created_at DESC"
    );
    return {
      menungguPersetujuan,
      linkBelumAda,
      keluhanBaru: keluhan.map((k) => ({ id: k.id, nama: k.judul, pelapor: k.nama, tanggal: formatTanggal(toISODate(k.created_at)) })),
      mitraTanpaAkun: mitra.map((p) => ({ id: p.id, nama: p.nama, jenis: p.jenis, jumlahAkun: Number(p.akun) })),
      templateBelumDikirim: template.map((t) => ({ id: t.id, nama: t.nama, kegiatan: t.kegiatan, workshopId: t.workshop_id })),
      permintaanAktivasi: aktivasi.map((u) => ({ id: u.id, nama: u.nama, email: u.email, nim: u.nim || '', tanggal: formatTanggal(toISODate(u.diminta)) })),
    };
  }

  /**
   * Data dashboard per role: antrean tugas ("apa yang perlu dikerjakan sekarang"),
   * alur sertifikat, tren bulanan pendaftar vs hadir, dan tingkat kehadiran per kegiatan.
   */
  async dashboard(user) {
    // Dimuat saat dipakai agar tidak terjadi dependensi melingkar antar-modul
    const certificatesService = require('../certificates/certificates.service');
    const role = user.role;
    const workshops = (await workshopsService.list(user)).filter((w) => !['draft', 'diajukan', 'ditolak'].includes(w.status));
    const [summary, submissions] = await Promise.all([
      this.summary(user),
      certificatesService.listSubmissions(user),
    ]);

    const count = (list, fn) => list.filter(fn).length;
    const top = (list, n = 5) => list.slice(0, n);
    const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    // Alur penandatanganan sertifikat
    const pipeline = {
      menungguMitra: count(submissions, (s) => s.status === 'menunggu-mitra'),
      menungguSekretariat: count(submissions, (s) => ['menunggu-sekretariat', 'siap-dikirim'].includes(s.status)),
      menungguRektor: count(submissions, (s) => s.status === 'menunggu-rektor'),
      diterbitkan: count(submissions, (s) => s.status === 'diterbitkan'),
    };

    // Antrean tugas
    const presensiMenunggu = workshops
      .filter((w) => w.menungguVerifikasi > 0)
      .sort((a, b) => b.menungguVerifikasi - a.menungguVerifikasi)
      .map((w) => ({ id: w.id, nama: w.nama, jumlah: w.menungguVerifikasi, tanggal: w.tanggal }));
    const belumDiajukan = workshops
      .filter((w) => w.status === 'selesai' && (!w.statusSertifikat || ['draf', 'ditolak-sekretariat'].includes(w.statusSertifikat)) && w.hadir > 0)
      .map((w) => ({ id: w.id, nama: w.nama, hadir: w.hadir, tanggal: w.tanggal }));
    const menungguTtdSaya = submissions
      .filter((s) => (role === 'mitra' && s.status === 'menunggu-mitra') || (role === 'rektor' && s.status === 'menunggu-rektor')
        || (role === 'sekretariat' && ['menunggu-sekretariat', 'siap-dikirim'].includes(s.status)))
      .map((s) => ({ id: s.id, nama: s.namaKegiatan, jumlah: s.jumlahSertifikat, tanggal: s.tanggalPengajuan }));

    // Antrean khusus Humas (pengelola sistem)
    const tugasHumas = role === 'humas' ? await this.tugasHumas(user) : {};

    // Tren bulanan berdasarkan tanggal kegiatan (6 bulan terakhir yang memiliki kegiatan)
    const perBulan = {};
    workshops.forEach((w) => {
      const key = (w.tanggalMulai || '').slice(0, 7);
      if (!key) return;
      perBulan[key] = perBulan[key] || { bulan: key, pendaftar: 0, hadir: 0, kegiatan: 0 };
      perBulan[key].pendaftar += w.pendaftar;
      perBulan[key].hadir += w.hadir;
      perBulan[key].kegiatan += 1;
    });
    const trend = Object.values(perBulan)
      .sort((a, b) => a.bulan.localeCompare(b.bulan))
      .slice(-6)
      .map((m) => ({ ...m, label: `${BULAN[Number(m.bulan.slice(5, 7)) - 1]} ${m.bulan.slice(0, 4)}` }));

    // Tingkat kehadiran kegiatan yang sudah/ sedang berjalan
    const kehadiran = workshops
      .filter((w) => ['berlangsung', 'selesai'].includes(w.status) && w.pendaftar > 0)
      .map((w) => ({ id: w.id, nama: w.nama, hadir: w.hadir, pendaftar: w.pendaftar, persen: Math.round((w.hadir / w.pendaftar) * 100), status: w.status }))
      .sort((a, b) => b.persen - a.persen);

    return {
      role,
      summary,
      pipeline,
      tasks: {
        presensiMenunggu: { total: presensiMenunggu.reduce((a, x) => a + x.jumlah, 0), items: top(presensiMenunggu) },
        belumDiajukan: { total: belumDiajukan.length, items: top(belumDiajukan) },
        menungguTtdSaya: { total: menungguTtdSaya.length, items: top(menungguTtdSaya) },
        ...Object.fromEntries(Object.entries(tugasHumas).map(([k, list]) => [k, { total: list.length, items: top(list) }])),
      },
      trend,
      kehadiran,
      pengajuanTerbaru: top(submissions).map((s) => ({ id: s.id, nama: s.namaKegiatan, status: s.status, jumlah: s.jumlahSertifikat, tanggal: s.tanggalPengajuan, sumber: s.sumber })),
      kegiatanTerdekat: summary.kegiatanTerdekat,
    };
  }

  /** Baris laporan per kegiatan */
  async workshops(user) {
    const workshops = (await workshopsService.list(user)).filter((w) => !['draft', 'diajukan', 'ditolak'].includes(w.status));
    return workshops.map((w) => ({
      id: w.id,
      kegiatan: w.nama,
      jenis: w.jenis,
      pelaksanaan: w.jenisPelaksanaan,
      periode: w.tanggal,
      tanggalISO: w.tanggalMulai,
      status: w.status,
      penyelenggara: w.penyelenggara,
      kuota: w.kuota,
      pendaftar: w.pendaftar,
      hadir: w.hadir,
      belumAbsen: w.belumAbsen,
      menungguVerifikasi: w.menungguVerifikasi,
      ditolak: w.ditolak,
    }));
  }

  /** Rekap presensi harian (kegiatan multi-hari dipecah per hari) */
  async daily(user) {
    const workshops = Object.fromEntries((await workshopsService.list(user)).map((w) => [w.id, w]));
    const rows = await this.repository.dailyAttendance(this.partnerOf(user));
    const out = [];
    const byWorkshop = {};
    rows.forEach((r) => { (byWorkshop[r.workshop_id] = byWorkshop[r.workshop_id] || []).push(r); });
    Object.values(byWorkshop).forEach((list) => {
      const r = list[0];
      const w = workshops[r.workshop_id];
      if (!w) return;
      const start = toISODate(r.tanggal_mulai);
      const end = toISODate(r.tanggal_selesai);
      // Setiap hari kegiatan tampil walau belum ada presensi
      for (let d = new Date(`${start}T00:00:00Z`), i = 1; d <= new Date(`${end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1), i += 1) {
        const iso = d.toISOString().slice(0, 10);
        const match = list.find((x) => x.tanggal && toISODate(x.tanggal) === iso);
        const hadir = Number(match ? match.hadir : 0);
        const pending = Number(match ? match.pending : 0);
        const ditolak = Number(match ? match.ditolak : 0);
        out.push({
          id: out.length + 1,
          workshopId: r.workshop_id,
          kegiatan: r.nama,
          jenis: w.jenis,
          pelaksanaan: r.mode === 'online' ? 'Online' : 'Offline',
          hari: `Hari ${i}`,
          tanggal: formatTanggal(iso),
          tanggalISO: iso,
          absensi: r.status_presensi === 'dibuka' ? 'Dibuka' : r.status_presensi === 'ditutup' ? 'Ditutup' : 'Belum Dibuka',
          sampelPeserta: w.pendaftar,
          hadir,
          menungguVerifikasi: pending,
          ditolak,
          belumAbsen: Math.max(0, w.pendaftar - hadir - pending - ditolak),
        });
      }
    });
    return out;
  }
}

/** Rata-rata satu desimal (null bila tidak ada data) */
const avg1 = (v) => (v == null ? null : Math.round(Number(v) * 10) / 10);

/**
 * Evaluasi kegiatan dari ulasan peserta: rata-rata penilaian kegiatan & pemateri,
 * jumlah ulasan dan tingkat respons (ulasan ÷ peserta hadir). Mitra hanya instansinya.
 */
ReportsService.prototype.evaluations = async function evaluations(user) {
  const { pool } = require('../../config/database');
  const partner = this.partnerOf(user);
  const [rows] = await pool.query(
    `SELECT w.id, w.slug, w.nama, w.jenis, w.pemateri, w.tanggal_mulai, w.status, p.nama AS mitra,
            COUNT(rv.id) AS ulasan, AVG(rv.rating) AS rata, AVG(rv.rating_pemateri) AS rata_pemateri,
            SUM(rv.rating >= 4) AS puas,
            (SELECT COUNT(DISTINCT r.id) FROM registrations r
               WHERE r.workshop_id = w.id AND EXISTS (SELECT 1 FROM attendances a WHERE a.registration_id = r.id AND a.status = 'hadir')) AS hadir
       FROM workshops w
       LEFT JOIN partners p ON p.id = w.partner_id
       LEFT JOIN workshop_reviews rv ON rv.workshop_id = w.id
      WHERE w.status NOT IN ('draft', 'diajukan', 'ditolak') ${partner ? 'AND (w.partner_id = ? OR w.partner2_id = ?)' : ''}
      GROUP BY w.id
      ORDER BY w.tanggal_mulai DESC`,
    partner ? [partner, partner] : []
  );
  const kegiatan = rows.map((r) => ({
    id: r.slug,
    kegiatan: r.nama,
    jenis: r.jenis,
    pemateri: r.pemateri || '-',
    penyelenggara: r.mitra || 'UNAND',
    tanggal: toISODate(r.tanggal_mulai),
    status: r.status,
    jumlahUlasan: Number(r.ulasan),
    jumlahHadir: Number(r.hadir),
    tingkatRespons: Number(r.hadir) ? Math.round((Number(r.ulasan) / Number(r.hadir)) * 100) : 0,
    rataRata: avg1(r.rata),
    rataRataPemateri: avg1(r.rata_pemateri),
    persenPuas: Number(r.ulasan) ? Math.round((Number(r.puas) / Number(r.ulasan)) * 100) : null,
  }));

  // Rekap per pemateri (nama pemateri dipisah koma)
  const perPemateri = {};
  for (const k of kegiatan.filter((x) => x.jumlahUlasan && x.rataRataPemateri != null)) {
    for (const nama of k.pemateri.split(/,|;| dan /).map((s) => s.trim()).filter((s) => s && s !== '-')) {
      const e = perPemateri[nama] || (perPemateri[nama] = { pemateri: nama, kegiatan: 0, ulasan: 0, total: 0 });
      e.kegiatan += 1; e.ulasan += k.jumlahUlasan; e.total += k.rataRataPemateri * k.jumlahUlasan;
    }
  }
  const pemateri = Object.values(perPemateri)
    .map((e) => ({ pemateri: e.pemateri, kegiatan: e.kegiatan, jumlahUlasan: e.ulasan, rataRata: avg1(e.total / e.ulasan) }))
    .sort((a, b) => b.rataRata - a.rataRata || b.jumlahUlasan - a.jumlahUlasan);

  const dinilai = kegiatan.filter((k) => k.jumlahUlasan);
  const totalUlasan = dinilai.reduce((n, k) => n + k.jumlahUlasan, 0);
  const [komentar] = await pool.query(
    `SELECT rv.id, rv.rating, rv.komentar, rv.updated_at, w.nama, w.slug, u.nama AS peserta FROM workshop_reviews rv
       JOIN workshops w ON w.id = rv.workshop_id JOIN users u ON u.id = rv.user_id
      WHERE rv.komentar IS NOT NULL AND rv.komentar <> '' ${partner ? 'AND (w.partner_id = ? OR w.partner2_id = ?)' : ''}
      ORDER BY rv.updated_at DESC LIMIT 60`,
    partner ? [partner, partner] : []
  );
  return {
    ringkasan: {
      totalUlasan,
      kegiatanDinilai: dinilai.length,
      rataRata: totalUlasan ? avg1(dinilai.reduce((n, k) => n + k.rataRata * k.jumlahUlasan, 0) / totalUlasan) : null,
      // Respons dihitung dari kegiatan yang sudah dinilai (kegiatan lama tanpa ulasan tidak menurunkan angka)
      hadirDinilai: dinilai.reduce((n, k) => n + k.jumlahHadir, 0),
      tingkatRespons: (() => { const h = dinilai.reduce((n, k) => n + k.jumlahHadir, 0); return h ? Math.min(100, Math.round((totalUlasan / h) * 100)) : 0; })(),
    },
    kegiatan,
    pemateri,
    komentarTerbaru: komentar.map((c) => ({ id: c.id, rating: c.rating, komentar: c.komentar, kegiatan: c.nama, kegiatanId: c.slug, peserta: c.peserta, tanggal: c.updated_at })),
  };
};

/**
 * Tren per tahun & per semester (Ganjil: Agu–Jan, Genap: Feb–Jul):
 * jumlah kegiatan, pendaftar, peserta hadir, tingkat kehadiran, sertifikat terbit, rata-rata ulasan.
 */
ReportsService.prototype.trend = async function trend(user) {
  const { pool } = require('../../config/database');
  const partner = this.partnerOf(user);
  const [rows] = await pool.query(
    `SELECT w.id, w.tanggal_mulai,
            (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id = w.id AND r.status IN ('terdaftar','selesai')) AS pendaftar,
            (SELECT COUNT(DISTINCT r.id) FROM registrations r WHERE r.workshop_id = w.id
               AND EXISTS (SELECT 1 FROM attendances a WHERE a.registration_id = r.id AND a.status = 'hadir')) AS hadir,
            (SELECT COUNT(*) FROM certificates c WHERE c.workshop_id = w.id) AS sertifikat,
            (SELECT COUNT(*) FROM workshop_reviews rv WHERE rv.workshop_id = w.id) AS ulasan,
            (SELECT SUM(rv.rating) FROM workshop_reviews rv WHERE rv.workshop_id = w.id) AS total_rating
       FROM workshops w
      WHERE w.status NOT IN ('draft', 'diajukan', 'ditolak', 'dibatalkan') ${partner ? 'AND (w.partner_id = ? OR w.partner2_id = ?)' : ''}`,
    partner ? [partner, partner] : []
  );
  const bucket = (map, key, label, r) => {
    const b = map[key] || (map[key] = { key, label, kegiatan: 0, pendaftar: 0, hadir: 0, sertifikat: 0, ulasan: 0, totalRating: 0 });
    b.kegiatan += 1; b.pendaftar += Number(r.pendaftar); b.hadir += Number(r.hadir);
    b.sertifikat += Number(r.sertifikat); b.ulasan += Number(r.ulasan); b.totalRating += Number(r.total_rating || 0);
  };
  const perTahun = {}; const perSemester = {};
  for (const r of rows) {
    const d = toISODate(r.tanggal_mulai); if (!d) continue;
    const y = Number(d.slice(0, 4)); const m = Number(d.slice(5, 7));
    bucket(perTahun, String(y), String(y), r);
    // Tahun akademik: Ganjil Agu–Jan, Genap Feb–Jul
    const ganjil = m >= 8 || m === 1;
    const ta = m >= 8 ? y : y - 1;
    const key = `${ta}-${ganjil ? 1 : 2}`;
    bucket(perSemester, key, `${ganjil ? 'Ganjil' : 'Genap'} ${ta}/${ta + 1}`, r);
  }
  const finish = (map) => Object.values(map).sort((a, b) => a.key.localeCompare(b.key)).map(({ totalRating, ...b }) => ({
    ...b,
    tingkatKehadiran: b.pendaftar ? Math.round((b.hadir / b.pendaftar) * 100) : 0,
    rataRataUlasan: b.ulasan ? avg1(totalRating / b.ulasan) : null,
  }));
  return { perTahun: finish(perTahun), perSemester: finish(perSemester) };
};

/**
 * Dashboard dampak mitra: rating rata-rata, kehadiran dibanding pendaftar (total & per kegiatan),
 * sebaran nilai ulasan, dan sebaran asal peserta (jenis peserta & prodi/unit kerja).
 * Mitra: kegiatan instansinya (mitra 1 atau 2). Humas/Rektor/Sekretariat: semua, atau ?partnerId.
 */
ReportsService.prototype.dampak = async function dampak(user, query = {}) {
  const { pool } = require('../../config/database');
  const partner = this.partnerOf(user) ?? (Number(query.partnerId) || null);
  const filter = partner ? 'AND (w.partner_id = ? OR w.partner2_id = ?)' : '';
  const params = partner ? [partner, partner] : [];
  const [rows] = await pool.query(
    `SELECT w.id, w.slug, w.nama, w.jenis, w.tanggal_mulai, w.status,
            (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id = w.id AND r.status IN ('terdaftar','selesai')) AS pendaftar,
            (SELECT COUNT(DISTINCT r.id) FROM registrations r WHERE r.workshop_id = w.id AND r.status IN ('terdaftar','selesai')
               AND EXISTS (SELECT 1 FROM attendances a WHERE a.registration_id = r.id AND a.status = 'hadir')) AS hadir,
            (SELECT COUNT(*) FROM certificates c WHERE c.workshop_id = w.id) AS sertifikat,
            (SELECT COUNT(*) FROM workshop_reviews rv WHERE rv.workshop_id = w.id) AS ulasan,
            (SELECT AVG(rv.rating) FROM workshop_reviews rv WHERE rv.workshop_id = w.id) AS rata
       FROM workshops w
      WHERE w.status NOT IN ('draft', 'diajukan', 'ditolak', 'dibatalkan') ${filter}
      ORDER BY w.tanggal_mulai DESC, w.id DESC`,
    params
  );
  const kegiatan = rows.map((r) => ({
    id: r.id, slug: r.slug, nama: r.nama, jenis: r.jenis, tanggal: toISODate(r.tanggal_mulai), status: r.status,
    pendaftar: Number(r.pendaftar), hadir: Number(r.hadir), sertifikat: Number(r.sertifikat),
    persenHadir: Number(r.pendaftar) ? Math.round((Number(r.hadir) / Number(r.pendaftar)) * 100) : null,
    ulasan: Number(r.ulasan), rating: avg1(r.rata),
  }));
  const sum = (k) => kegiatan.reduce((n, x) => n + x[k], 0);
  const pendaftar = sum('pendaftar');
  const hadir = sum('hadir');
  const ulasan = sum('ulasan');

  const [dist] = await pool.query(
    `SELECT rv.rating, COUNT(*) AS n FROM workshop_reviews rv JOIN workshops w ON w.id = rv.workshop_id
      WHERE w.status NOT IN ('draft', 'diajukan', 'ditolak', 'dibatalkan') ${filter} GROUP BY rv.rating`,
    params
  );
  const distribusiRating = [5, 4, 3, 2, 1].map((bintang) => ({ bintang, jumlah: Number(dist.find((d) => Number(d.rating) === bintang)?.n || 0) }));

  // Asal peserta: peserta unik yang terdaftar pada kegiatan mitra
  const [peserta] = await pool.query(
    `SELECT DISTINCT u.id, u.jenis_peserta, u.prodi, u.unit_kerja FROM registrations r
       JOIN workshops w ON w.id = r.workshop_id JOIN users u ON u.id = r.user_id
      WHERE r.status IN ('terdaftar','selesai') AND w.status NOT IN ('draft', 'diajukan', 'ditolak', 'dibatalkan') ${filter}`,
    params
  );
  const hitung = (vals, maks) => {
    const m = new Map();
    for (const v of vals) m.set(v, (m.get(v) || 0) + 1);
    const urut = [...m.entries()].map(([label, jumlah]) => ({ label, jumlah }))
      .sort((a, b) => (a.label === 'Tidak diisi') - (b.label === 'Tidak diisi') || b.jumlah - a.jumlah || a.label.localeCompare(b.label));
    if (urut.length <= maks) return urut;
    const lain = urut.slice(maks - 1).reduce((n, x) => n + x.jumlah, 0);
    return [...urut.slice(0, maks - 1), { label: 'Lainnya', jumlah: lain }];
  };
  const asalJenis = hitung(peserta.map((p) => p.jenis_peserta || 'Tidak diisi'), 6);
  const asalUnit = hitung(peserta.map((p) => (p.prodi || p.unit_kerja || '').trim()).filter(Boolean), 8);

  return {
    ringkasan: {
      kegiatan: kegiatan.length,
      kegiatanSelesai: kegiatan.filter((k) => k.status === 'selesai').length,
      pendaftar, hadir,
      tingkatKehadiran: pendaftar ? Math.round((hadir / pendaftar) * 100) : null,
      sertifikat: sum('sertifikat'),
      totalUlasan: ulasan,
      rataRating: ulasan ? avg1(kegiatan.reduce((n, k) => n + (k.rating || 0) * k.ulasan, 0) / ulasan) : null,
      pesertaUnik: peserta.length,
    },
    // 10 kegiatan terbaru yang sudah ada pendaftar (urutan kronologis untuk grafik)
    kegiatan: kegiatan.filter((k) => k.pendaftar > 0).slice(0, 10).reverse(),
    distribusiRating,
    asalPeserta: { jenis: asalJenis, unit: asalUnit, tanpaUnit: peserta.length - asalUnit.reduce((n, x) => n + x.jumlah, 0) },
  };
};

module.exports = new ReportsService();
