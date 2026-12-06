/** Hasil nomor untuk urutan ke-n (sama dengan aturan backend) */
export function contohNomor({ nomorMode, nomorFormat, nomorAwal }, urutan = 1, jumlah = 100) {
  const fmt = String(nomorFormat || '').trim();
  if (!fmt) return 'Nomor otomatis sistem';
  if (nomorMode === 'sama') return fmt;
  const awal = Number(nomorAwal) || 1;
  const width = Math.max(3, String(awal + jumlah).length);
  const num = String(awal - 1 + urutan).padStart(width, '0');
  return fmt.includes('{n}') ? fmt.replace('{n}', num) : fmt;
}

/** Pesan galat penomoran (null bila valid): mode urut wajib memuat {n} di format nomor */
export function galatNomor({ nomorMode, nomorFormat }) {
  const fmt = String(nomorFormat || '').trim();
  if (nomorMode !== 'sama' && fmt && !fmt.includes('{n}')) {
    return 'Format nomor urut wajib memuat {n} sebagai posisi nomor urut (mis. {n}/UN16/WS/XI/2026). Tanpa {n}, nomor tidak dapat diurutkan — tambahkan {n} atau pilih "Satu nomor untuk semua".';
  }
  return null;
}
