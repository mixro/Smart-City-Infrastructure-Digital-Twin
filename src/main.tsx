import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { startRouting } from './lib/route'
import './styles.css'
import './learn.css'

startRouting()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Register the service worker in production builds so the site installs as a standalone app.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support is optional */ })
  })
}
