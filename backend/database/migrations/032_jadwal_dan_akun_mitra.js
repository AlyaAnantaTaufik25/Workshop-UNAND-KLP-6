/**
 * 032 — Penyesuaian masukan uji coba:
 * - Status kegiatan selesai tepat pada jam selesai yang tampil di jadwal. Aturan lama
 *   "batas_selesai" (jadwal dimajukan → tetap menunggu jam selesai semula) dihapus karena jadwal
 *   yang sudah lewat kini tidak dapat diisi lagi.
 * - Penanggung jawab mitra kini diisi di Kelola Mitra: instansi yang belum punya data penanggung
 *   jawab diisi dari nama akun mitranya.
 */
async function up(conn) {
  await conn.query('UPDATE workshops SET batas_selesai = NULL WHERE batas_selesai IS NOT NULL');
  const [res] = await conn.query(
    `UPDATE partners p
        JOIN (SELECT u.partner_id, MIN(u.nama) AS nama FROM users u JOIN roles r ON r.id = u.role_id
               WHERE r.code = 'mitra' AND u.partner_id IS NOT NULL GROUP BY u.partner_id) a ON a.partner_id = p.id
        SET p.penanggung_jawab = a.nama
      WHERE p.penanggung_jawab IS NULL OR TRIM(p.penanggung_jawab) = ''`
  );
  console.log(`[Migrate] 032: batas_selesai dihapus; ${res.affectedRows} mitra diisi penanggung jawabnya.`);
}

module.exports = { up };
