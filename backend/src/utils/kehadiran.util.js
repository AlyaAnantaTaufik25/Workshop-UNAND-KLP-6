/**
 * Syarat kehadiran sertifikat (kegiatan multi-sesi).
 *   total sesi = jumlah tanggal pada tanggal_list, atau jumlah hari rentang tanggal_mulai..tanggal_selesai
 *   lulus      = hadir valid minimal 1 sesi
 * (Fitur "minimal % kehadiran" sudah dihapus — migrasi 022.)
 * Fragmen SQL dipakai di semua kueri penerima sertifikat agar hitungannya identik.
 */
const totalSesiSql = (w) => `(CASE WHEN ${w}.tanggal_list IS NOT NULL AND JSON_LENGTH(${w}.tanggal_list) > 0
  THEN JSON_LENGTH(${w}.tanggal_list) ELSE DATEDIFF(${w}.tanggal_selesai, ${w}.tanggal_mulai) + 1 END)`;
const minSesiSql = () => '1';
const sesiHadirSql = (r) => `(SELECT COUNT(DISTINCT a.tanggal) FROM attendances a WHERE a.registration_id = ${r}.id AND a.status = 'hadir')`;
const lulusSql = (w, r) => `${sesiHadirSql(r)} >= ${minSesiSql(w)}`;

/** Versi JS untuk tampilan peserta: { totalSesi, hadirSesi, minSesi, persen, memenuhi } */
function syaratKehadiran({ totalSesi, hadirSesi }) {
  const total = Math.max(1, Number(totalSesi) || 1);
  const hadir = Number(hadirSesi) || 0;
  return { totalSesi: total, hadirSesi: hadir, minSesi: 1, persen: Math.round((hadir / total) * 100), memenuhi: hadir >= 1 };
}

module.exports = { totalSesiSql, minSesiSql, sesiHadirSql, lulusSql, syaratKehadiran };
