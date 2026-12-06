import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './components/ui-polish.css'
import './components/motion.css'
import './components/dashboard.css'
import './components/design-language.css'
import './components/compact-ui.css'
import './components/liquid-glass.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { DialogHost } from './components/Dialog.jsx'
import ResponsiveTables from './components/ResponsiveTables.jsx'
import { initSentry, laporkanGalat } from './sentry'
import { initPwa } from './pwa'

// Monitoring error (opsional, aktif bila VITE_SENTRY_DSN diisi)
initSentry()
// PWA: service worker + tawaran muat ulang saat ada versi baru
initPwa()

createRoot(document.getElementById('root'), {
  onUncaughtError: (error, info) => { console.error(error); laporkanGalat(error, info) },
}).render(
  <StrictMode>
    <AuthProvider>
      <App />
      {/* Dialog konfirmasi & toast global yang seragam */}
      <DialogHost />
      {/* Tabel otomatis menjadi kartu di layar kecil */}
      <ResponsiveTables />
    </AuthProvider>
  </StrictMode>,
)
