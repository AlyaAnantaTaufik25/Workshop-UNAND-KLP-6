import { registerSW } from 'virtual:pwa-register';
import { dialog, toast } from './components/Dialog';

export function initPwa() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const perbarui = registerSW({
    async onNeedRefresh() {
      const ok = await dialog.confirm({
        title: 'Versi baru tersedia',
        message: 'Pembaruan SERTA UNAND siap dipasang. Simpan pekerjaan Anda, lalu muat ulang untuk memakai versi terbaru.',
        confirmText: 'Muat ulang sekarang',
        cancelText: 'Nanti',
      });
      if (ok) perbarui(true);
    },
    onOfflineReady() {
      toast('Aplikasi siap dibuka walau koneksi terputus.');
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const cek = () => reg.update().catch(() => {});
      setInterval(cek, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cek(); });
    },
  });
}
