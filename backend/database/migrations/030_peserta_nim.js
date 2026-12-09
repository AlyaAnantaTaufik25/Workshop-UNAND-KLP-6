/**
 * 030 — Peserta = mahasiswa UNAND, masuk memakai NIM (Peraturan Rektor UNAND No. 14/2020 Pasal 10).
 * - Email boleh kosong (peserta tidak wajib email).
 * - Peserta tanpa NIM (data contoh Dosen/Umum/Profesional) dibuatkan NIM 10 digit:
 *   TT (tahun masuk) + 1 (Sarjana) + 15 (Fak. Teknologi Informasi) + 2 (prodi) + 2 (jalur) + 3 digit nomor urut.
 * - Seluruh peserta berjenis 'Mahasiswa'; NIM unik.
 */
async function up(conn) {
  await conn.query('ALTER TABLE users MODIFY email VARCHAR(150) NULL');
  await conn.query("UPDATE users SET nim = NULL WHERE nim IS NOT NULL AND TRIM(nim) = ''");
  await conn.query('UPDATE users SET nim = TRIM(nim) WHERE nim IS NOT NULL');

  const [ada] = await conn.query('SELECT nim FROM users WHERE nim IS NOT NULL');
  const terpakai = new Set(ada.map((r) => r.nim));
  const [tanpa] = await conn.query(
    `SELECT u.id, YEAR(u.created_at) AS th FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.code = 'peserta' AND u.nim IS NULL ORDER BY u.id`
  );
  for (const u of tanpa) {
    const tt = String((Number(u.th) || new Date().getFullYear()) - 1).slice(-2);
    let urut = 1;
    let nim;
    do { nim = `${tt}11522${String(urut++).padStart(3, '0')}`; } while (terpakai.has(nim));
    terpakai.add(nim);
    await conn.query('UPDATE users SET nim = ? WHERE id = ?', [nim, u.id]);
  }

  await conn.query(
    `UPDATE users u JOIN roles r ON r.id = u.role_id SET u.jenis_peserta = 'Mahasiswa',
        u.prodi = COALESCE(NULLIF(u.prodi, ''), 'Sistem Informasi')
      WHERE r.code = 'peserta'`
  );
  await conn.query('ALTER TABLE users ADD UNIQUE KEY uq_users_nim (nim)');
  console.log(`[Migrate] 030: ${tanpa.length} peserta dibuatkan NIM.`);
}

module.exports = { up };
