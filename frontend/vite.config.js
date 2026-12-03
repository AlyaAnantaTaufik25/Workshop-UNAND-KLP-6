import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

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
  plugins: [react()],
  server: {
    host: true, // dengarkan juga di IP jaringan, bukan hanya localhost
    allowedHosts: true, // izinkan host tunnel (VS Code port forwarding, ngrok, dll.)
    proxy: {
      '/api': keBackend,
      '/uploads': keBackend,
    },
  },
})
