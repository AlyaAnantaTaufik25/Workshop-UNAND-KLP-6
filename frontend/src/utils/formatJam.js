/**
 * Format jam otomatis (24 jam, "HH:MM") saat pengguna mengetik.
 *   "9"    → "09:"      "930"  → "09:30"     "1530" → "15:30"
 *   "25"   → "23:"      "1275" → "12:59"     "9.30" / "9:30" → "09:30"
 */

/** Saat mengetik. `sebelumnya` dipakai agar menghapus titik dua tidak langsung dibuat ulang. */
export function formatJamKetik(raw, sebelumnya = '') {
  let digit = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (!digit) return '';
  // Jam diawali 3–9 pasti satu digit: "9" → "09"
  if (Number(digit[0]) > 2) digit = `0${digit}`.slice(0, 4);
  let jam = digit.slice(0, 2);
  if (jam.length === 2 && Number(jam) > 23) jam = '23';
  let menit = digit.slice(2, 4);
  // Menit diawali 6–9 pasti satu digit: "096" → "09:06"
  if (menit.length === 1 && Number(menit) > 5) menit = `0${menit}`;
  if (menit.length === 2 && Number(menit) > 59) menit = '59';
  const menghapus = String(raw || '').length < String(sebelumnya || '').length;
  if (jam.length < 2) return jam;
  if (!menit) return menghapus ? jam : `${jam}:`;
  return `${jam}:${menit}`;
}

/** Saat kolom ditinggalkan: lengkapi menjadi "HH:MM" ("9" → "09:00", "09:3" → "09:30") */
export function lengkapiJam(nilai) {
  const v = formatJamKetik(nilai);
  if (!v) return '';
  const [jam, menit = ''] = v.split(':');
  return `${jam.padStart(2, '0')}:${menit.padEnd(2, '0')}`;
}

/** Jam valid "HH:MM" (00:00–23:59) */
export const jamValid = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
