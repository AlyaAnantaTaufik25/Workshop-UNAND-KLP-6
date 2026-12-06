import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Backend Express saat pengembangan. Frontend memanggil `/api` & `/uploads` secara
// relatif, lalu Vite meneruskannya ke backend — sama seperti nginx di produksi.
// Dengan begitu aplikasi tetap jalan saat dibuka lewat port forwarding / tunnel /
// IP jaringan (cukup forward port 5173 saja).
const BACKEND = globalThis.process?.env.VITE_BACKEND_URL || 'http://localhost:5000'

const keBackend = {
  target: BACKEND,
  changeOrigin: true,
  configure: (proxy) => {
    // Lewat proxy, browser melihatnya sebagai same-origin. Samakan Origin dengan
    // backend agar pemeriksaan CSRF/CORS backend tidak menolak host tunnel.
    proxy.on('proxyReq', (proxyReq) => {
      if (proxyReq.getHeader('origin')) proxyReq.setHeader('origin', BACKEND)
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // PWA: bisa dipasang ke layar utama & cangkang aplikasi tetap terbuka saat offline.
    // Data API & berkas unggahan (bukti presensi, tanda tangan) TIDAK di-cache service worker
    // karena berisi data pribadi; hanya aset statis aplikasi yang disimpan.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['logo-unand-sm.png', 'apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: 'SERTA UNAND — Sistem E-Registrasi & Tanda tangan Andalas',
        short_name: 'SERTA',
        description: 'Sistem Informasi Manajemen Workshop Universitas Andalas — pendaftaran, presensi, dan sertifikat elektronik.',
        lang: 'id',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#14532d',
        background_color: '#f7f8fa',
        categories: ['education', 'productivity'],
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Cari Workshop', url: '/peserta/cari-workshop', icons: [{ src: '/pwa-192.png', sizes: '192x192' }] },
          { name: 'Workshop Saya', url: '/peserta/workshop-saya', icons: [{ src: '/pwa-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
        // Berkas besar yang jarang dipakai tidak di-precache (dimuat & di-cache saat diperlukan)
        globIgnores: ['**/login-unand.jpg', '**/logo-unand.png', '**/logo-unand-transparent.png', '**/assets/pdf.worker*', '**/assets/exceljs*', '**/assets/esm-*'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        // Rute server (API, unggahan, dokumentasi API) tidak dilayani dari cache
        navigateFallbackDenylist: [/^\/api/, /^\/uploads\//, /^\/api-docs/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 20, maxAgeSeconds: 365 * 24 * 3600 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // Aset ber-hash (tidak pernah berubah isinya) yang tidak di-precache
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: { cacheName: 'aset-aplikasi', expiration: { maxEntries: 40, maxAgeSeconds: 90 * 24 * 3600 } },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/(login-unand\.jpg|logo-unand(-transparent)?\.png)$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'gambar-statis' },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: true, // dengarkan juga di IP jaringan, bukan hanya localhost
    allowedHosts: true, // izinkan host tunnel (VS Code port forwarding, ngrok, dll.)
    proxy: {
      '/api': keBackend,
      '/uploads': keBackend,
    },
  },
})
