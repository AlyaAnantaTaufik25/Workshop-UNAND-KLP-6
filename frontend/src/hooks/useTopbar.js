import { useEffect } from 'react';

const HARI_INI = () => new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

/**
 * Bilah atas tidak lagi mengulang judul halaman (judul sudah ada di PageHeader).
 * Judul halaman dipakai untuk judul tab browser; bilah atas menampilkan tanggal hari ini.
 */
export default function useTopbar(pageTitle) {
  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} · Workshop UNAND` : 'Workshop UNAND';
  }, [pageTitle]);
  return HARI_INI();
}
