const { lulusSql } = require('../../utils/kehadiran.util');
const { pool } = require('../../config/database');
const notifier = require('../../services/notifier.service');

const SUBMISSION_SELECT = `
  SELECT s.*, w.id AS w_id, w.slug, w.nama AS workshop_nama, w.jenis, w.sumber, w.penyelenggara, w.partner_id, w.partner2_id,
         w.tanggal_mulai, w.tanggal_selesai, p.nama AS partner_nama, p2.nama AS partner2_nama,
         p.ttd_nama AS partner_ttd_nama, p.ttd_jabatan AS partner_ttd_jabatan, p2.ttd_nama AS partner2_ttd_nama, p2.ttd_jabatan AS partner2_ttd_jabatan,
         COALESCE(s.mitra2_ttd_nama, um2.nama) AS mitra2_signer, COALESCE(s.mitra2_ttd_jabatan, CONCAT('Pimpinan ', COALESCE(p2.nama, 'Mitra'))) AS mitra2_jabatan,
         t.nama AS template_nama, t.desain_key, t.warna_utama,
         COALESCE(s.mitra_ttd_nama, um.nama) AS mitra_signer, COALESCE(s.mitra_ttd_jabatan, CONCAT('Pimpinan ', COALESCE(p.nama, 'Mitra'))) AS mitra_jabatan,
         ur.nama AS rektor_signer, uw.nama AS rektor_wakil, uv.nama AS verifier,
         (SELECT COUNT(*) FROM registrations r
            WHERE r.workshop_id = w.id AND r.status IN ('terdaftar','selesai') AND ${lulusSql('w', 'r')}) AS jumlah_hadir,
         (SELECT COALESCE(sn.nama, u.nama) FROM registrations r JOIN users u ON u.id = r.user_id
            LEFT JOIN sertifikat_nama sn ON sn.workshop_id = r.workshop_id AND sn.user_id = r.user_id
            WHERE r.workshop_id = w.id AND ${lulusSql('w', 'r')} ORDER BY r.id LIMIT 1) AS penerima_contoh
  FROM certificate_submissions s
  JOIN workshops w ON w.id = s.workshop_id
  LEFT JOIN partners p ON p.id = w.partner_id
  LEFT JOIN partners p2 ON p2.id = w.partner2_id
  LEFT JOIN certificate_templates t ON t.id = s.template_id
  LEFT JOIN users um ON um.id = s.mitra_signed_by
  LEFT JOIN users um2 ON um2.id = s.mitra2_signed_by
  LEFT JOIN users ur ON ur.id = s.rektor_signed_by
  LEFT JOIN users uw ON uw.id = s.rektor_diwakilkan_by
  LEFT JOIN users uv ON uv.id = s.verified_by


`;

/**
 * Data Access Layer untuk modul certificates
 */
class CertificatesRepository {
  constructor() {
    this.db = pool;
  }

  // ── Template
  // Satu template dapat dipakai banyak kegiatan; pemakaian dibaca dari pengajuan (certificate_submissions)
  static get TEMPLATE_COLS() {
    return `t.*, t.berkas_data IS NOT NULL AS has_berkas,
              EXISTS (
                SELECT 1 FROM certificate_submissions cs
                WHERE cs.template_id = t.id
                  AND (
                    cs.mitra_signed_at IS NOT NULL
                    OR cs.mitra2_signed_at IS NOT NULL
                    OR cs.rektor_signed_at IS NOT NULL
                    OR cs.status IN ('menunggu-rektor', 'siap-dikirim', 'diterbitkan')
                  )
              ) AS sudah_ditandatangani`;
  }

  /** Lampirkan daftar kegiatan yang memakai tiap template (t.pemakaian) */
  async withPemakaian(rows, partnerId = null) {
    if (!rows.length) return rows;
    const [uses] = await this.db.query(
      `SELECT s.template_id, s.id AS sub_id, s.status, s.catatan_tolak, s.ditolak_at,
              w.id AS workshop_id, w.nama, w.tanggal_mulai, w.tanggal_selesai, w.partner_id, w.partner2_id
         FROM certificate_submissions s JOIN workshops w ON w.id = s.workshop_id
        WHERE s.template_id IN (?) ${partnerId ? 'AND (w.partner_id = ? OR w.partner2_id = ?)' : ''}
        ORDER BY w.tanggal_mulai DESC, w.id DESC`,
      partnerId ? [rows.map((r) => r.id), partnerId, partnerId] : [rows.map((r) => r.id)]
    );
    for (const r of rows) r.pemakaian = uses.filter((u) => Number(u.template_id) === Number(r.id));
    return rows;
  }

  async templates({ partnerId, ownerUnand, library } = {}) {
    const where = [];
    const params = [];
    if (partnerId) { where.push('t.partner_id = ?'); params.push(partnerId); }
    if (ownerUnand) where.push('t.partner_id IS NULL');
    if (library !== undefined) { where.push('t.is_library = ?'); params.push(library ? 1 : 0); }
    const [rows] = await this.db.query(
      `SELECT ${CertificatesRepository.TEMPLATE_COLS}
       FROM certificate_templates t
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.is_library DESC, t.created_at DESC, t.id DESC`,
      params
    );
    return this.withPemakaian(rows, partnerId || null);
  }

  async template(id, partnerId = null) {
    const [rows] = await this.db.query(`SELECT ${CertificatesRepository.TEMPLATE_COLS} FROM certificate_templates t WHERE t.id = ?`, [id]);
    if (!rows[0]) return null;
    return (await this.withPemakaian(rows, partnerId))[0];
  }

  async workshopByName(nama) {
    const [rows] = await this.db.query('SELECT id FROM workshops WHERE nama = ? ORDER BY id DESC LIMIT 1', [nama]);
    return rows[0] || null;
  }

  async insert(table, data) {
    const [res] = await this.db.query(`INSERT INTO \`${table}\` SET ?`, [data]);
    return res.insertId;
  }

  async updateRow(table, id, data) {
    if (!Object.keys(data).length) return;
    await this.db.query(`UPDATE \`${table}\` SET ? WHERE id = ?`, [data, id]);
  }

  async deleteRow(table, id) {
    await this.db.query(`DELETE FROM \`${table}\` WHERE id = ?`, [id]);
  }

  // ── Pengajuan
  async submissions({ partnerId } = {}) {
    const [rows] = await this.db.query(
      `${SUBMISSION_SELECT} ${partnerId ? 'WHERE (w.partner_id = ? OR w.partner2_id = ?)' : ''} ORDER BY s.tanggal_pengajuan DESC`,
      partnerId ? [partnerId, partnerId] : []
    );
    return rows;
  }

  async submission(id) {
    const [rows] = await this.db.query(`${SUBMISSION_SELECT} WHERE s.id = ?`, [id]);
    return rows[0] || null;
  }

  async submissionByWorkshop(workshopId) {
    const [rows] = await this.db.query('SELECT * FROM certificate_submissions WHERE workshop_id = ?', [workshopId]);
    return rows[0] || null;
  }

  async attendeesOf(workshopId) {
    const [rows] = await this.db.query(
      // Hanya peserta yang memenuhi syarat kehadiran (minimal % sesi, lihat kehadiran.util)
      // nama = nama di sertifikat (isian mitra bila ada, selain itu nama akun); nama_akun = nama akun asli
      `SELECT r.user_id, COALESCE(sn.nama, u.nama) AS nama, u.nama AS nama_akun, sn.nama IS NOT NULL AS nama_kustom,
              u.email, c.nomor, c.code
       FROM registrations r JOIN workshops w ON w.id = r.workshop_id JOIN users u ON u.id = r.user_id
       LEFT JOIN sertifikat_nama sn ON sn.workshop_id = r.workshop_id AND sn.user_id = r.user_id
       LEFT JOIN certificates c ON c.workshop_id = r.workshop_id AND c.user_id = r.user_id
       WHERE r.workshop_id = ? AND r.status IN ('terdaftar','selesai') AND ${lulusSql('w', 'r')}
       ORDER BY u.nama`,
      [workshopId]
    );
    return rows;
  }

  // ── Sertifikat
  async certificatesOfUser(userId) {
    const [rows] = await this.db.query(
      `SELECT c.*, w.slug, w.sumber, w.penyelenggara, p.nama AS partner_nama, p2.nama AS partner2_nama
       FROM certificates c JOIN workshops w ON w.id = c.workshop_id LEFT JOIN partners p ON p.id = w.partner_id
       LEFT JOIN partners p2 ON p2.id = w.partner2_id
       WHERE c.user_id = ? ORDER BY c.issued_at DESC`,
      [userId]
    );
    return rows;
  }

  async certificateByCode(code) {
    const [rows] = await this.db.query(
      `SELECT c.*, w.slug, w.nama AS workshop_nama, w.sumber, w.penyelenggara, w.tanggal_mulai, w.tanggal_selesai,
              w.partner_id, w.partner2_id, p.nama AS partner_nama, p2.nama AS partner2_nama
       FROM certificates c JOIN workshops w ON w.id = c.workshop_id LEFT JOIN partners p ON p.id = w.partner_id
       LEFT JOIN partners p2 ON p2.id = w.partner2_id
       WHERE c.code = ? OR c.nomor = ?`,
      [code, code]
    );
    return rows[0] || null;
  }

  /** Notifikasi + real-time + email (lihat services/notifier.service.js) */
  async notify(data) {
    await notifier.notifyRow(data);
  }
}

module.exports = new CertificatesRepository();
