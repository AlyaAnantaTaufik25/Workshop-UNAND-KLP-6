const { pool } = require('../../config/database');

/**
 * Data Access Layer untuk modul partners
 */
class PartnersRepository {
  constructor() {
    this.db = pool;
  }

  async findAll(partnerId = null) {
    const [rows] = await this.db.query(
      `SELECT p.*, GROUP_CONCAT(w.nama ORDER BY w.tanggal_mulai DESC SEPARATOR '\\n') AS kegiatan,
              (SELECT COUNT(*) FROM users u JOIN roles r ON r.id = u.role_id
                WHERE u.partner_id = p.id AND r.code = 'mitra' AND u.status = 'Aktif') AS akun_aktif
       FROM partners p LEFT JOIN workshops w ON w.partner_id = p.id OR w.partner2_id = p.id
       ${partnerId ? 'WHERE p.id = ?' : ''}
       GROUP BY p.id ORDER BY p.nama`,
      partnerId ? [partnerId] : []
    );
    // Akun pengguna mitra per instansi (query terpisah: tidak bergantung GROUP_CONCAT / pemisah teks)
    if (rows.length) {
      const [akun] = await this.db.query(
        `SELECT u.id, u.partner_id, u.status, u.email, u.nama FROM users u JOIN roles r ON r.id = u.role_id
          WHERE r.code = 'mitra' AND u.partner_id IN (?) ORDER BY u.nama`,
        [rows.map((r) => r.id)]
      );
      for (const r of rows) {
        r.akun = akun.filter((a) => Number(a.partner_id) === Number(r.id))
          .map((a) => ({ id: a.id, status: a.status, email: a.email, nama: a.nama }));
      }
    }
    return rows;
  }

  async findById(id) {
    const rows = await this.findAll(id);
    return rows[0] || null;
  }

  async create(data) {
    const [res] = await this.db.query('INSERT INTO partners SET ?', [data]);
    return res.insertId;
  }

  async update(id, data) {
    await this.db.query('UPDATE partners SET ? WHERE id = ?', [data, id]);
  }

  async remove(id) {
    await this.db.query('DELETE FROM partners WHERE id = ?', [id]);
  }
}

module.exports = new PartnersRepository();
