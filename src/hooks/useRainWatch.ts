import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchLocationSnapshot } from '../api/weather'
import type { LocationResult, LocationSnapshot } from '../api/types'
import { locationKey } from '../api/weather'

const NOTIFIED_KEY = 'atmos-rain-watch-notified-v2'
/** Don't repeat the same heads-up for this long, even if the app is closed and reopened */
const REPEAT_AFTER_MS = 12 * 3600_000

// Kept in localStorage (sessionStorage is wiped each time the iPhone app relaunches, which made
// the same "Weather alert active near…" notification fire on every open)
function loadNotified(): Map<string, number> {
  const out = new Map<string, number>()
  try {
    const raw = localStorage.getItem(NOTIFIED_KEY)
    if (raw) {
      const cutoff = Date.now() - REPEAT_AFTER_MS
      for (const [k, at] of Object.entries(JSON.parse(raw) as Record<string, number>)) {
        if (typeof at === 'number' && at > cutoff) out.set(k, at)
      }
    }
  } catch {
    /* ignore */
  }
  return out
}

function saveNotified(m: Map<string, number>) {
  try {
    const recent = [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 50)
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(Object.fromEntries(recent)))
  } catch {
    /* ignore */
  }
}

async function notify(title: string, body: string, tag: string) {
  try {
    const { showLocalAlert } = await import('../api/push')
    await showLocalAlert(title, body, tag)
    return
  } catch {
    /* fall through */
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  try {
    new Notification(title, { body, icon: '/icons/icon-192.png', tag })
  } catch {
    /* ignore */
  }
}

/**
 * Polls favorite locations (+ optional current) for approaching rain
 * and fires browser notifications.
 */
export function useRainWatch(
  favorites: LocationResult[],
  enabled: boolean,
  currentLoc: LocationResult | null,
  homeLoc?: LocationResult | null,
  workLoc?: LocationResult | null,
) {
  const [snapshots, setSnapshots] = useState<LocationSnapshot[]>([])
  const [loading, setLoading] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const notified = useRef(loadNotified())

  const refresh = useCallback(async () => {
    const mobile =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches
    // Mobile: only poll when notifications are on (big network savings)
    if (mobile && !enabled) {
      setSnapshots([])
      setLoading(false)
      return
    }
    if (typeof document !== 'undefined' && document.hidden) return

    const map = new Map<string, LocationResult>()
    // Exact home + work always watched when set
    if (homeLoc) map.set(`home:${locationKey(homeLoc)}`, homeLoc)
    if (workLoc) map.set(`work:${locationKey(workLoc)}`, workLoc)
    // Cap network fan-out on mobile
    const favCap = mobile ? 2 : 6
    for (const p of favorites.slice(0, favCap)) {
      map.set(locationKey(p), p)
    }
    // Skip re-fetching current location on mobile — main weather already covers it
    if (currentLoc && !mobile) map.set(locationKey(currentLoc), currentLoc)
    else if (currentLoc && mobile && !favorites.length && !homeLoc && !workLoc) {
      map.set(locationKey(currentLoc), currentLoc)
    }
    const places = [...map.values()]
    if (!places.length) {
      setSnapshots([])
      return
    }
    setLoading(true)
    try {
      const results = await Promise.all(places.map((p) => fetchLocationSnapshot(p)))
      const snaps = results.filter(Boolean) as LocationSnapshot[]
      setSnapshots(snaps)

      if (!enabled) return

      for (const s of snaps) {
        // Rain approaching
        if (s.precipSoon && s.rainStartsInMin != null && s.rainStartsInMin <= 90) {
          const key = `rain-${locationKey(s.location)}-${Math.floor(s.rainStartsInMin / 15)}`
          if (!notified.current.has(key)) {
            notified.current.set(key, Date.now())
            const startAt = new Date(Date.now() + s.rainStartsInMin * 60_000)
            const leaveAt = new Date(
              Date.now() + Math.max(0, s.rainStartsInMin - 20) * 60_000,
            )
            const clock = (d: Date) =>
              d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
            const msg =
              s.rainStartsInMin <= 5
                ? `Rain starting now near ${s.location.name}`
                : `Rain starts at ${clock(startAt)} near ${s.location.name} · leave by ${clock(leaveAt)}`
            setBanner(msg)
            window.setTimeout(() => setBanner(null), 8000)
            void notify('Solara rain watch', msg, key)
          }
        }

        // Alerts on favorites
        if (s.hasAlert) {
          const key = `fav-alert-${locationKey(s.location)}`
          if (!notified.current.has(key)) {
            notified.current.set(key, Date.now())
            const msg = `Weather alert active near ${s.location.name}`
            setBanner(msg)
            window.setTimeout(() => setBanner(null), 8000)
            void notify('Solara alert', msg, key)
          }
        }
      }
      saveNotified(notified.current)
    } finally {
      setLoading(false)
    }
  }, [favorites, enabled, currentLoc, homeLoc, workLoc])

  const currentLat = currentLoc?.latitude
  const currentLon = currentLoc?.longitude
  const workLat = workLoc?.latitude
  const homeLat = homeLoc?.latitude

  useEffect(() => {
    const mobile =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches
    // Mobile without notify: never start the rain-watch network loop
    if (mobile && !enabled) {
      setSnapshots([])
      return
    }
    const start = window.setTimeout(() => void refresh(), mobile ? 8000 : 2000)
    if (!favorites.length && currentLat == null && homeLat == null && workLat == null) {
      return () => window.clearTimeout(start)
    }
    const id = window.setInterval(() => void refresh(), (mobile ? 20 : 10) * 60 * 1000)
    return () => {
      window.clearTimeout(start)
      window.clearInterval(id)
    }
  }, [refresh, favorites.length, currentLat, currentLon, enabled, homeLat, workLat])

  return { snapshots, loading, banner, refresh }
}
