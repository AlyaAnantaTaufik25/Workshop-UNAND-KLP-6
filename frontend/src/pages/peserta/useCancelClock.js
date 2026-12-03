import { useEffect, useState } from 'react';

// setTimeout tidak bisa menunggu lebih dari ~24,8 hari; cek ulang paling lama tiap 1 jam
const MAKS_TUNGGU = 60 * 60 * 1000;

/**
 * Mengembalikan waktu sekarang dan memicu render ulang tepat saat batas pembatalan (H-24 jam)
 * terdekat terlewati, sehingga tombol "Batalkan" hilang tanpa perlu memuat ulang halaman.
 */
export default function useCancelClock(deadlines) {
  const [now, setNow] = useState(() => Date.now());
  const kunci = (deadlines || []).filter(Boolean).join('|');

  useEffect(() => {
    const berikutnya = kunci.split('|').map(Date.parse).filter(t => Number.isFinite(t) && t > now);
    if (!berikutnya.length) return undefined;
    const tunggu = Math.min(Math.min(...berikutnya) - now + 50, MAKS_TUNGGU);
    const id = setTimeout(() => setNow(Date.now()), tunggu);
    return () => clearTimeout(id);
  }, [kunci, now]);

  return now;
}
