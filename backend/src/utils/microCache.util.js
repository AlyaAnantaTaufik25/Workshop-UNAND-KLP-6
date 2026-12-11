/**
 * Cache singkat di memori untuk kueri baca yang sangat sering dan mahal (katalog kegiatan).
 *
 * - Umur entri diatur KATALOG_CACHE_MS (bawaan 3000 ms; 0 = nonaktif; di NODE_ENV=test bawaan 0
 *   karena pengujian mengubah basis data langsung lewat SQL).
 * - Seluruh entri dibuang setiap ada permintaan pengubah data yang berhasil (lihat app.js), sehingga
 *   perubahan dari pengguna langsung terlihat. Perubahan dari scheduler terlihat paling lambat setelah umur entri habis.
 * - Hanya untuk tampilan. Aturan bisnis (kuota, presensi) tetap divalidasi langsung ke basis data.
 * - Permintaan bersamaan untuk kunci yang sama berbagi satu kueri (tidak terjadi "thundering herd").
 */
const store = new Map();
let generasi = 0;

const umur = () => {
  const v = process.env.KATALOG_CACHE_MS;
  if (v !== undefined && v !== '') return Math.max(0, Number(v) || 0);
  return process.env.NODE_ENV === 'test' ? 0 : 3000;
};

/** Ambil dari cache atau jalankan `muat()` lalu simpan hasilnya */
async function ambil(kunci, muat) {
  const ttl = umur();
  if (!ttl) return muat();
  const ada = store.get(kunci);
  if (ada && ada.sampai > Date.now()) return ada.janji;
  const gen = generasi;
  const janji = muat();
  store.set(kunci, { janji, sampai: Date.now() + ttl });
  try {
    return await janji;
  } catch (err) {
    if (store.get(kunci)?.janji === janji) store.delete(kunci);
    throw err;
  } finally {
    // Data berubah selama kueri berjalan → hasil ini mungkin usang, jangan dipakai ulang
    if (gen !== generasi && store.get(kunci)?.janji === janji) store.delete(kunci);
  }
}

/** Buang seluruh cache (dipanggil setelah data berubah) */
function bersihkan() {
  generasi++;
  store.clear();
}

module.exports = { ambil, bersihkan, umur };
