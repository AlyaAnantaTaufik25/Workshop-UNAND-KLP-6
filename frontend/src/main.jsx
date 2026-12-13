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

initSentry()
initPwa()

createRoot(document.getElementById('root'), {
  onUncaughtError: (error, info) => { console.error(error); laporkanGalat(error, info) },
}).render(
  <StrictMode>
    <AuthProvider>
      <App />
      <DialogHost />
      <ResponsiveTables />
    </AuthProvider>
  </StrictMode>,
)
