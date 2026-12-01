/** Hasil nomor untuk urutan ke-n (sama dengan aturan backend) */
export function contohNomor({ nomorMode, nomorFormat, nomorAwal }, urutan = 1, jumlah = 100) {
  const fmt = String(nomorFormat || '').trim();
  if (!fmt) return '(format bawaan sistem)';
  if (nomorMode === 'sama') return fmt;
  const awal = Number(nomorAwal) || 1;
  const width = Math.max(3, String(awal + jumlah).length);
  const num = String(awal - 1 + urutan).padStart(width, '0');
  return fmt.includes('{n}') ? fmt.replace('{n}', num) : `${fmt}${num}`;
}
