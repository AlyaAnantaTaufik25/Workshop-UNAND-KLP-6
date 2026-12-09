/**
 * NIM UNAND (Peraturan Rektor UNAND No. 14/2020 Pasal 10) — 10 digit:
 * TT (tahun masuk) + jenjang (1–9, 1 = Sarjana) + fakultas (01–15)
 * + prodi (1–9) + jalur masuk (1–9) + nomor urut (001–999).
 * Sama dengan backend (src/utils/nim.util.js) dan aplikasi mobile.
 * @returns {string|null} pesan kesalahan, atau null bila NIM valid
 */
export function cekNim(nilai) {
  const v = String(nilai ?? '').trim()
  if (!/^\d{10}$/.test(v)) return 'NIM harus 10 digit angka (contoh: 2311522008)'
  if (v[2] === '0') return 'Digit ke-3 NIM (kode jenjang) tidak boleh 0'
  const fakultas = Number(v.slice(3, 5))
  if (fakultas < 1 || fakultas > 15) return 'Digit ke-4–5 NIM (kode fakultas) harus 01–15'
  if (v[5] === '0') return 'Digit ke-6 NIM (kode prodi) tidak boleh 0'
  if (v[6] === '0') return 'Digit ke-7 NIM (kode jalur masuk) tidak boleh 0'
  if (v.slice(7) === '000') return 'Nomor urut NIM (3 digit terakhir) tidak boleh 000'
  return null
}
