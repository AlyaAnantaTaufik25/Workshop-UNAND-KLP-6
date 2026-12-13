const { pool } = require('../../config/database');
const { partnerSql, partnerParams } = require('../../utils/partner.util');

/** Query dasar kegiatan beserta lokasi, mitra, status sertifikat, dan statistik peserta */
const BASE_SELECT = `
  SELECT w.*, l.gedung, l.ruangan, l.lokasi AS lokasi_alamat, l.latitude, l.longitude, l.radius,
         p.nama AS partner_nama, p.jenis AS partner_jenis, p2.nama AS partner2_nama, p2.jenis AS partner2_jenis,
         s.status AS sertifikat_status, s.id AS submission_id,
         st.pendaftar, st.waiting, st.hadir, st.pending, st.ditolak
  FROM workshops w
  LEFT JOIN locations l ON l.id = w.location_id
  LEFT JOIN partners p ON p.id = w.partner_id
  LEFT JOIN partners p2 ON p2.id = w.partner2_id
  LEFT JOIN certificate_submissions s ON s.workshop_id = w.id
  LEFT JOIN (
    SELECT r.workshop_id,
      SUM(r.status IN ('terdaftar','selesai')) AS pendaftar,
      SUM(r.status = 'waiting') AS waiting,
      SUM(r.status IN ('terdaftar','selesai') AND COALESCE(a.hadir,0) > 0) AS hadir,
      SUM(r.status IN ('terdaftar','selesai') AND COALESCE(a.hadir,0) = 0 AND COALESCE(a.pending,0) > 0) AS pending,
      SUM(r.status IN ('terdaftar','selesai') AND COALESCE(a.hadir,0) = 0 AND COALESCE(a.pending,0) = 0 AND COALESCE(a.ditolak,0) > 0) AS ditolak
    FROM registrations r
    LEFT JOIN (
      SELECT registration_id, SUM(status = 'hadir') AS hadir, SUM(status = 'pending') AS pending, SUM(status = 'ditolak') AS ditolak
      FROM attendances GROUP BY registration_id
    ) a ON a.registration_id = r.id
    GROUP BY r.workshop_id
  ) st ON st.workshop_id = w.id
`;

/**
 * Versi untuk SATU kegiatan (detail, presensi, pendaftaran): statistik dihitung hanya dari pendaftaran
 * kegiatan itu (memakai indeks), bukan dari seluruh tabel. Hasil identik dengan BASE_SELECT.
 * Sengaja TANPA `LATERAL` agar jalan di MySQL 5.7/8 maupun MariaDB (hosting bersama): id kegiatan
 * dikirim sebagai parameter ke subquery statistik (lihat findOne).
 */
const SELECT_SATU = BASE_SELECT.slice(0, BASE_SELECT.indexOf('LEFT JOIN (')) + `LEFT JOIN (
    SELECT ? AS workshop_id,
      SUM(x.status IN ('terdaftar','selesai')) AS pendaftar,
      SUM(x.status = 'waiting') AS waiting,
      SUM(x.status IN ('terdaftar','selesai') AND x.hadir > 0) AS hadir,
      SUM(x.status IN ('terdaftar','selesai') AND x.hadir = 0 AND x.pending > 0) AS pending,
      SUM(x.status IN ('terdaftar','selesai') AND x.hadir = 0 AND x.pending = 0 AND x.ditolak > 0) AS ditolak
    FROM (
      SELECT r.status, COALESCE(SUM(a.status = 'hadir'), 0) AS hadir, COALESCE(SUM(a.status = 'pending'), 0) AS pending,
             COALESCE(SUM(a.status = 'ditolak'), 0) AS ditolak
      FROM registrations r LEFT JOIN attendances a ON a.registration_id = r.id
      WHERE r.workshop_id = ?
      GROUP BY r.id, r.status
    ) x
  ) st ON st.workshop_id = w.id
`;

/**
 * Data Access Layer untuk modul workshops
 */
class WorkshopsRepository {
  constructor() {
    this.db = pool;
  }

  /**
   * Filter katalog:
   *  - tema / jenis : satu atau beberapa nilai (array) — kategori kegiatan
   *  - mode         : 'online' | 'offline'
   *  - dari / sampai: rentang tanggal (YYYY-MM-DD), kegiatan yang beririsan dengan rentang
   *  - adaKuota     : hanya kegiatan yang kuotanya masih tersisa (atau tanpa batas)
   */
  async findAll({ partnerId, publicOnly, status, search, tema, jenis, mode, dari, sampai, adaKuota, arsip = false } = {}) {
    const where = [];
    const params = [];
    // Kegiatan diarsipkan disembunyikan dari daftar; arsip=true → hanya daftar arsip
    where.push(arsip ? 'w.diarsipkan_at IS NOT NULL' : 'w.diarsipkan_at IS NULL');
    if (partnerId) { where.push(partnerSql('w')); params.push(...partnerParams(partnerId)); }
    // Draf & kegiatan yang menunggu persetujuan Humas belum tampil ke peserta / publik
    if (publicOnly) where.push("w.status NOT IN ('draft', 'diajukan', 'ditolak')");
    if (status) { where.push('w.status = ?'); params.push(status); }
    if (search) {
      where.push('(w.nama LIKE ? OR w.penyelenggara LIKE ? OR w.tema LIKE ? OR w.pemateri LIKE ?)');
      params.push(...Array(4).fill(`%${search}%`));
    }
    if (tema?.length) { where.push(`w.tema IN (${tema.map(() => '?').join(',')})`); params.push(...tema); }
    if (jenis?.length) { where.push(`w.jenis IN (${jenis.map(() => '?').join(',')})`); params.push(...jenis); }
    if (mode) { where.push('w.mode = ?'); params.push(mode); }
    if (dari) { where.push('w.tanggal_selesai >= ?'); params.push(dari); }
    if (sampai) { where.push('w.tanggal_mulai <= ?'); params.push(sampai); }
    if (adaKuota) where.push("w.status NOT IN ('selesai','dibatalkan') AND (w.kuota IS NULL OR COALESCE(st.pendaftar, 0) < w.kuota)");
    const [rows] = await this.db.query(
      `${BASE_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY w.tanggal_mulai DESC, w.id DESC`,
      params
    );
    return rows;
  }

  /** Nilai kategori (tema & jenis) yang dipakai kegiatan publik — untuk pilihan filter katalog */
  async kategori() {
    const [tema] = await this.db.query(
      `SELECT tema AS nama, COUNT(*) AS jumlah FROM workshops
       WHERE tema IS NOT NULL AND tema <> '' AND status NOT IN ('draft','diajukan','ditolak') AND diarsipkan_at IS NULL
       GROUP BY tema ORDER BY jumlah DESC, tema`
    );
    const [jenis] = await this.db.query(
      `SELECT jenis AS nama, COUNT(*) AS jumlah FROM workshops
       WHERE status NOT IN ('draft','diajukan','ditolak') AND diarsipkan_at IS NULL GROUP BY jenis ORDER BY jumlah DESC, jenis`
    );
    return { tema, jenis };
  }

  /** Riwayat minat peserta: tema & jenis kegiatan yang pernah didaftari (bukan dibatalkan) */
  async minatPeserta(userId) {
    const [rows] = await this.db.query(
      `SELECT w.tema, w.jenis, COUNT(*) AS n FROM registrations r JOIN workshops w ON w.id = r.workshop_id
       WHERE r.user_id = ? AND r.status <> 'dibatalkan' GROUP BY w.tema, w.jenis`,
      [userId]
    );
    const [[u]] = await this.db.query('SELECT jenis_peserta FROM users WHERE id = ?', [userId]);
    return { rows, jenisPeserta: u?.jenis_peserta || null };
  }

  /** Cari berdasarkan id numerik atau slug */
  async findOne(idOrSlug) {
    const isNum = /^\d+$/.test(String(idOrSlug));
    let id = isNum ? Number(idOrSlug) : null;
    if (!isNum) {
      const [[w]] = await this.db.query('SELECT id FROM workshops WHERE slug = ?', [idOrSlug]);
      if (!w) return null;
      id = w.id;
    }
    const [rows] = await this.db.query(`${SELECT_SATU} WHERE w.id = ?`, [id, id, id]);
    return rows[0] || null;
  }

  async participants(workshopId) {
    const [regs] = await this.db.query(
      `SELECT r.*, u.nama, u.email, u.nim, u.prodi, u.jenis_peserta FROM registrations r JOIN users u ON u.id = r.user_id
       WHERE r.workshop_id = ? ORDER BY r.status = 'waiting', r.queue_no, r.registered_at, r.id`,
      [workshopId]
    );
    const [atts] = await this.db.query(
      `SELECT a.* FROM attendances a JOIN registrations r ON r.id = a.registration_id
       WHERE r.workshop_id = ? ORDER BY a.tanggal, a.id`,
      [workshopId]
    );
    return { regs, atts };
  }

  async slugExists(slug, exceptId = 0) {
    const [rows] = await this.db.query('SELECT id FROM workshops WHERE slug = ? AND id <> ?', [slug, exceptId]);
    return rows.length > 0;
  }

  async findPartnerById(id) {
    const [rows] = await this.db.query('SELECT id, nama FROM partners WHERE id = ?', [Number(id)]);
    return rows[0] || null;
  }

  /** Instansi mitra punya minimal satu akun mitra berstatus aktif? */
  async partnerHasActiveAccount(partnerId) {
    const [[row]] = await this.db.query(
      `SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.partner_id = ? AND r.code = 'mitra' AND u.status = 'Aktif'`, [partnerId]
    );
    return Number(row.n) > 0;
  }

  async findPartnerByName(nama) {
    const [rows] = await this.db.query('SELECT id, nama FROM partners WHERE nama = ?', [nama]);
    return rows[0] || null;
  }

  async findLocation(gedung, ruangan) {
    const [rows] = await this.db.query('SELECT id FROM locations WHERE gedung = ? AND ruangan = ?', [gedung, ruangan]);
    return rows[0] || null;
  }

  async create(data) {
    const [res] = await this.db.query('INSERT INTO workshops SET ?', [data]);
    return res.insertId;
  }

  async update(id, data) {
    if (!Object.keys(data).length) return;
    await this.db.query('UPDATE workshops SET ? WHERE id = ?', [data, id]);
  }

  async remove(id) {
    await this.db.query('DELETE FROM workshops WHERE id = ?', [id]);
  }

  async completeRegistrations(id) {
    await this.db.query("UPDATE registrations SET status = 'selesai' WHERE workshop_id = ? AND status = 'terdaftar'", [id]);
  }

  /** Pendaftaran milik user (portal peserta) */
  async registrationsOfUser(userId) {
    const [regs] = await this.db.query(
      `SELECT r.*, w.slug, w.tanggal_mulai, w.tanggal_selesai, w.tanggal_list
       FROM registrations r JOIN workshops w ON w.id = r.workshop_id WHERE r.user_id = ? ORDER BY r.registered_at`,
      [userId]
    );
    const [atts] = await this.db.query(
      `SELECT a.* FROM attendances a JOIN registrations r ON r.id = a.registration_id WHERE r.user_id = ? ORDER BY a.tanggal, a.submitted_at`,
      [userId]
    );
    return { regs, atts };
  }
}

module.exports = new WorkshopsRepository();
