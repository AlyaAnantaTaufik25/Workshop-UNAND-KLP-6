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
