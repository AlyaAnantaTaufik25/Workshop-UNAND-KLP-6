import { useEffect } from 'react';

const BASE_ICON = '/logo-unand-sm.png';
let baseImage = null;

/** Gambar ulang favicon: logo UNAND + lencana merah berisi jumlah notifikasi */
function drawFavicon(count) {
  const link = document.querySelector('link[rel~="icon"]');
  if (!link) return;
  if (!count) { link.href = BASE_ICON; return; }
  const paint = () => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(baseImage, 0, 0, size, size);
    const label = count > 9 ? '9+' : String(count);
    const r = 17;
    ctx.beginPath();
    ctx.arc(size - r, r, r, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${label.length > 1 ? 18 : 22}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, size - r, r + 1);
    try { link.href = canvas.toDataURL('image/png'); } catch { /* abaikan */ }
  };
  if (baseImage?.complete) { paint(); return; }
  baseImage = new Image();
  baseImage.onload = paint;
  baseImage.src = BASE_ICON;
}

/**
 * Bilah atas tidak mengulang judul halaman (judul sudah ada di PageHeader).
 * Judul tab browser = judul halaman, diawali jumlah notifikasi belum dibaca, mis. "(3) Dashboard · Workshop UNAND".
 * Favicon ikut menampilkan lencana jumlah notifikasi.
 */
export default function useTopbar(pageTitle, unread = 0) {
  useEffect(() => {
    const judul = pageTitle ? `${pageTitle} · Workshop UNAND` : 'Workshop UNAND';
    document.title = unread > 0 ? `(${unread > 99 ? '99+' : unread}) ${judul}` : judul;
  }, [pageTitle, unread]);
  useEffect(() => {
    drawFavicon(unread);
  }, [unread]);
  // Kembalikan favicon & judul bawaan saat keluar dari portal
  useEffect(() => () => { drawFavicon(0); document.title = 'Workshop UNAND'; }, []);
}
