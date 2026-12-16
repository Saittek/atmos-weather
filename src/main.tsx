import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { I18nProvider } from './i18n/I18nProvider'
import { initNativeShell, isNativeApp } from './lib/native'
import { applyMobilePerfClass, loadAdSenseDeferred, scheduleIdle } from './utils/device'
import { detectLocale, saveLocale } from './i18n/messages'

// Document language early for a11y / SEO
try {
  saveLocale(detectLocale())
} catch {
  /* ignore */
}

applyMobilePerfClass()
if (typeof window !== 'undefined') {
  let resizeTimer = 0
  window.addEventListener(
    'resize',
    () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => applyMobilePerfClass(), 200)
    },
    { passive: true },
  )
  // AdSense after first paint — huge win on mid-range phones
  // The website is ad-supported; the iPhone/Android app shows no ads (AdSense isn't allowed inside apps).
  if (import.meta.env.PROD && !isNativeApp()) loadAdSenseDeferred()
}

void initNativeShell()

// Web: keep sheets above the on-screen keyboard (iOS Safari shrinks only the visual viewport)
if (!isNativeApp() && typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport
  const syncKb = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    document.documentElement.style.setProperty('--sx-kb', `${kb > 80 ? kb : 0}px`)
  }
  vv.addEventListener('resize', syncKb)
  vv.addEventListener('scroll', syncKb)
}

const rootEl = document.getElementById('root')
// Solara no longer has accounts: forget any old sign-in kept on this device
try {
  for (const k of ['solara-auth-token', 'atmos-auth-token', 'solara-auth-session', 'solara-auth-email']) localStorage.removeItem(k)
} catch {
  /* ignore */
}

if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary>
        <BrowserRouter>
          <I18nProvider>
            <App />
          </I18nProvider>
        </BrowserRouter>
      </ErrorBoundary>
    </StrictMode>,
  )
}

// Service worker: register after idle so it doesn't fight first weather fetch
if ('serviceWorker' in navigator && !isNativeApp() && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    scheduleIdle(() => {
      void navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {})
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        })
        .catch(() => {})
    }, 6000)
  })
}
