/**
 * NIM UNAND (Peraturan Rektor UNAND No. 14/2020 Pasal 10) — 10 digit:
 *   TT   tahun masuk (2 digit)
 *   J    kode jenjang (1–9; 1 = Sarjana)
 *   FF   kode fakultas (01–15; 15 = FTI)
 *   P    kode program studi (1–9)
 *   M    kode jalur masuk (1–9)
 *   UUU  nomor urut (001–999)
 * Aturan yang sama dipakai web (KelolaPengguna/impor) dan aplikasi mobile.
 */
const NIM_10_DIGIT = /^\d{10}$/;

/** Pesan kesalahan bila NIM tidak sesuai struktur, atau null bila valid. */
function cekNim(nilai) {
  const v = String(nilai ?? '').trim();
  if (!NIM_10_DIGIT.test(v)) return 'NIM harus 10 digit angka (contoh: 2311522008)';
  if (v[2] === '0') return 'Digit ke-3 NIM (kode jenjang) tidak boleh 0';
  const fakultas = Number(v.slice(3, 5));
  if (fakultas < 1 || fakultas > 15) return 'Digit ke-4–5 NIM (kode fakultas) harus 01–15';
  if (v[5] === '0') return 'Digit ke-6 NIM (kode prodi) tidak boleh 0';
  if (v[6] === '0') return 'Digit ke-7 NIM (kode jalur masuk) tidak boleh 0';
  if (v.slice(7) === '000') return 'Nomor urut NIM (3 digit terakhir) tidak boleh 000';
  return null;
}

module.exports = { NIM_10_DIGIT, cekNim, nimValid: (v) => cekNim(v) === null };
