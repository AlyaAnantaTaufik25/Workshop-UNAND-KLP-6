const { pool } = require('../../config/database');
const { kodeCocok } = require('../../utils/qrRotasi.util');

/**
 * Data Access Layer untuk modul attendance
 */
class AttendanceRepository {
  constructor() {
    this.db = pool;
  }

  async findRegistration(userId, workshopId) {
    const [rows] = await this.db.query('SELECT * FROM registrations WHERE user_id = ? AND workshop_id = ?', [userId, workshopId]);
    return rows[0] || null;
  }

  async findForDay(registrationId, tanggal) {
    const [rows] = await this.db.query('SELECT * FROM attendances WHERE registration_id = ? AND tanggal = ?', [registrationId, tanggal]);
    return rows[0] || null;
  }

  async findRegistrationById(id) {
    const [rows] = await this.db.query(
      `SELECT r.*, u.nama FROM registrations r JOIN users u ON u.id = r.user_id WHERE r.id = ?`, [id]
    );
    return rows[0] || null;
  }

  async findById(id) {
    const [rows] = await this.db.query(
      `SELECT a.*, r.workshop_id, r.user_id, w.partner_id, w.partner2_id, w.mode, w.nama AS workshop_nama, w.slug AS workshop_slug FROM attendances a
       JOIN registrations r ON r.id = a.registration_id JOIN workshops w ON w.id = r.workshop_id WHERE a.id = ?`,
      [id]
    );
    return rows[0] || null;
  }

  async upsert(registrationId, tanggal, data) {
    const existing = await this.findForDay(registrationId, tanggal);
    if (existing) {
      await this.db.query('UPDATE attendances SET ? WHERE id = ?', [data, existing.id]);
      return existing.id;
    }
    const [res] = await this.db.query('INSERT INTO attendances SET ?', [{ ...data, registration_id: registrationId, tanggal }]);
    return res.insertId;
  }

  /** Presensi QR + lokasi terakhir peserta (24 jam) — dasar deteksi perpindahan mustahil */
  async lokasiTerakhir(userId) {
    const [[row]] = await this.db.query(
      `SELECT a.latitude, a.longitude, a.submitted_at FROM attendances a JOIN registrations r ON r.id = a.registration_id
        WHERE r.user_id = ? AND a.method = 'qr-location' AND a.latitude IS NOT NULL AND a.longitude IS NOT NULL
          AND a.submitted_at >= (NOW() - INTERVAL 1 DAY)
        ORDER BY a.submitted_at DESC LIMIT 1`, [userId]);
    return row || null;
  }

  /** Koordinat persis sama (7 desimal) dengan peserta lain pada sesi yang sama */
  async koordinatIdentik(workshopId, tanggal, userId, lat, lng) {
    const [[row]] = await this.db.query(
      `SELECT a.id FROM attendances a JOIN registrations r ON r.id = a.registration_id
        WHERE r.workshop_id = ? AND a.tanggal = ? AND r.user_id <> ? AND a.latitude = ? AND a.longitude = ? LIMIT 1`,
      [workshopId, tanggal, userId, Number(lat.toFixed(7)), Number(lng.toFixed(7))]);
    return Boolean(row);
  }

  async update(id, data) {
    await this.db.query('UPDATE attendances SET ? WHERE id = ?', [data, id]);
  }

  async createToken(workshopId, token, expiresAt, userId) {
    await this.db.query('INSERT INTO attendance_tokens SET ?', [{ workshop_id: workshopId, token, expires_at: expiresAt, created_by: userId }]);
  }

  /** Kode presensi dinamis (berganti tiap 30 detik) cocok dengan salah satu sesi absensi aktif */
  async validToken(workshopId, token) {
    const [rows] = await this.db.query('SELECT token FROM attendance_tokens WHERE workshop_id = ? AND expires_at > NOW()', [workshopId]);
    return kodeCocok(workshopId, rows.map((r) => r.token), token);
  }

  /** Sesi absensi aktif terbaru (benih kode dinamis + kapan berakhir) */
  async activeSession(workshopId) {
    const [rows] = await this.db.query('SELECT token, expires_at FROM attendance_tokens WHERE workshop_id = ? AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [workshopId]);
    return rows[0] || null;
  }

  async hasActiveTokens(workshopId) {
    const [rows] = await this.db.query('SELECT id FROM attendance_tokens WHERE workshop_id = ? AND expires_at > NOW() LIMIT 1', [workshopId]);
    return rows.length > 0;
  }

  /** Sertifikat peserta (pemilik pendaftaran) untuk kegiatan ini sudah terbit */
  async hasCertificate(registrationId) {
    const [rows] = await this.db.query(
      `SELECT 1 FROM certificates c JOIN registrations r ON r.workshop_id = c.workshop_id AND r.user_id = c.user_id
       WHERE r.id = ? LIMIT 1`, [registrationId]
    );
    return rows.length > 0;
  }

  /** Peserta sudah hadir / menunggu verifikasi pada salah satu hari kegiatan */
  async hasValidAttendance(registrationId) {
    const [rows] = await this.db.query("SELECT 1 FROM attendances WHERE registration_id = ? AND status IN ('hadir', 'pending') LIMIT 1", [registrationId]);
    return rows.length > 0;
  }
}

module.exports = new AttendanceRepository();
