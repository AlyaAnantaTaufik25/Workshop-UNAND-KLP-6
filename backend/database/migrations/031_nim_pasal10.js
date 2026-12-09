/**
 * 031 — Rapikan NIM peserta yang tidak sesuai struktur Pasal 10
 * (Peraturan Rektor UNAND No. 14/2020): TT + jenjang + fakultas 01–15 + prodi + jalur + urut 3 digit.
 * Data contoh lama ada yang hanya "10 digit angka" (mis. fakultas 99 / urut 000).
 * NIM yang tidak valid diganti: TT lama dipertahankan (bila angka), lalu 1 (Sarjana) + 15 (FTI)
 * + kode prodi (Teknik Komputer 1, Sistem Informasi 2, Informatika 3, lainnya 2) + jalur 1 + nomor urut unik.
 * NIM yang sudah valid tidak diubah.
 */
const { cekNim } = require('../../src/utils/nim.util');

const KODE_PRODI = { 'teknik komputer': '1', 'sistem informasi': '2', informatika: '3' };

async function up(conn) {
  const [peserta] = await conn.query(
    `SELECT u.id, u.nim, u.prodi, YEAR(u.created_at) AS th FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.code = 'peserta' AND u.nim IS NOT NULL ORDER BY u.id`
  );
  const [semua] = await conn.query('SELECT nim FROM users WHERE nim IS NOT NULL');
  const terpakai = new Set(semua.map((r) => r.nim));
  let diubah = 0;
  for (const u of peserta) {
    if (!cekNim(u.nim)) continue;
    const tt = /^\d{2}/.test(u.nim) ? u.nim.slice(0, 2) : String((Number(u.th) || new Date().getFullYear()) - 1).slice(-2);
    const prodi = KODE_PRODI[String(u.prodi || '').trim().toLowerCase()] || '2';
    let urut = 1;
    let nim;
    do { nim = `${tt}115${prodi}1${String(urut++).padStart(3, '0')}`; } while (terpakai.has(nim) && urut <= 999);
    if (terpakai.has(nim)) throw new Error(`031: nomor urut NIM habis untuk angkatan ${tt}`);
    terpakai.add(nim);
    await conn.query('UPDATE users SET nim = ? WHERE id = ?', [nim, u.id]);
    console.log(`[Migrate] 031: NIM ${u.nim} → ${nim} (user #${u.id})`);
    diubah += 1;
  }
  console.log(`[Migrate] 031: ${diubah} NIM peserta dirapikan sesuai Pasal 10.`);
}

module.exports = { up };
