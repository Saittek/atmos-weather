import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { IntroSplash } from './redesign/IntroSplash'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
/* Legacy domain modules (split from App.css) → light residuals → redesign layers */
import './App.css'
import './theme-light.css'
import './styles/tokens.css'
import './styles/redesign.css'
import './styles/redesign-m2m3.css'
import './styles/redesign-m4.css'
import './styles/globe-modern.css'
import './styles/mode-pages.css'
import './styles/glance.css'
import { applyTheme, bootstrapTheme, readStoredTheme } from './lib/theme'
import { trackPageView } from './lib/analytics'
import { detectLocale, t as translate } from './i18n/messages'

// Apply before first paint of lazy routes (dashboard is not the only entry)
bootstrapTheme()

const ExplorePage = lazy(() => import('./redesign/ExplorePage').then((m) => ({ default: m.ExplorePage })))
const HomePage = lazy(() => import('./redesign/HomePage').then((m) => ({ default: m.HomePage })))
const RadarPage = lazy(() => import('./pages/RadarPage'))
const GlobePage = lazy(() => import('./pages/GlobePage'))
const StormChaserPage = lazy(() => import('./pages/StormChaserPage'))
const StargazePage = lazy(() => import('./pages/StargazePage'))
const TravelPage = lazy(() => import('./travel/TravelPage').then((m) => ({ default: m.TravelPage })))

function RouteFallback() {
  const msg = translate(detectLocale(), 'app.loading')
  return (
    <div className="route-fallback" role="status" aria-live="polite">
      <div className="spinner large" />
      <p>{msg}</p>
    </div>
  )
}

/** Keep html[data-theme] in sync on every route (incl. auto / system changes). */
function ThemeSync() {
  useEffect(() => {
    const apply = () => applyTheme(readStoredTheme())
    apply()
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const onScheme = () => {
      if (readStoredTheme() === 'auto') apply()
    }
    mq.addEventListener('change', onScheme)
    // Other tabs / settings writes
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'atmos-weather-prefs-v2') apply()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      mq.removeEventListener('change', onScheme)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return null
}

/** Privacy-light page views (path buckets only). */
function AnalyticsRoute() {
  const loc = useLocation()
  useEffect(() => {
    trackPageView(loc.pathname)
  }, [loc.pathname])
  return null
}

/** Reset scroll on path change (SPA navigations feel snappier / less janky). */
function ScrollToTop() {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    // Full-screen map routes own their own scroll lock — don't fight them
    if (pathname === '/radar' || pathname === '/globe' || pathname === '/earth') return
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  return (
    <>
      <ThemeSync />
      <IntroSplash />
      <ScrollToTop />
      <AnalyticsRoute />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/classic" element={<Navigate to="/" replace />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/radar" element={<RadarPage />} />
          <Route path="/radar-classic" element={<Navigate to="/radar" replace />} />
          <Route path="/globe" element={<GlobePage />} />
          <Route path="/globe-classic" element={<Navigate to="/globe" replace />} />
          <Route path="/earth" element={<GlobePage />} />
          <Route path="/chase" element={<StormChaserPage />} />
          <Route path="/chase-classic" element={<Navigate to="/chase" replace />} />
          <Route path="/storm" element={<StormChaserPage />} />
          <Route path="/travel" element={<TravelPage />} />
          <Route path="/trip" element={<TravelPage />} />
          <Route path="/stargaze" element={<StargazePage />} />
          <Route path="/stargaze-classic" element={<Navigate to="/stargaze" replace />} />
          <Route path="/astro" element={<StargazePage />} />
          <Route path="/stars" element={<StargazePage />} />
          <Route path="/reset-password" element={<Navigate to="/" replace />} />
          <Route path="/forgot-password" element={<Navigate to="/" replace />} />
          <Route path="/widget" element={<Navigate to="/" replace />} />
          <Route path="/w" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  )
}
