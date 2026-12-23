/**
 * Travel tab: driving route + the weather at each point at the time you'll be there.
 * Route comes from our worker (/api/route — Apple Maps when configured), with a direct
 * OSRM fallback so the feature still works if the worker is unreachable.
 */
import { getApiBase } from '../lib/native'

export type LatLon = [number, number]

export interface Place {
  name: string
  label: string
  lat: number
  lon: number
}

export interface DriveRoute {
  provider: string
  /** Road name from Apple Maps, when it gives one */
  name?: string
  distanceM: number
  durationS: number
  coords: LatLon[]
}

export type Cond = 'clear' | 'cloud' | 'rain' | 'snow' | 'blow' | 'fog' | 'ice' | 'storm'

export const COND_COLOUR: Record<Cond, string> = {
  clear: '#9AD6FF',
  cloud: '#B5C2D4',
  rain: '#5FA8FF',
  snow: '#FFFFFF',
  fog: '#C9B8E8',
  blow: '#FF9A5A',
  ice: '#FF6FA8',
  storm: '#FF5A5A',
}
export const DARK_COLOUR = '#33406A'

export const COND_LABEL: Record<Cond, string> = {
  clear: 'Clear',
  cloud: 'Cloudy',
  rain: 'Rain',
  snow: 'Snow',
  fog: 'Fog',
  blow: 'Blowing snow',
  ice: 'Freezing rain',
  storm: 'Thunderstorms',
}

const COND_SCORE: Record<Cond, number> = { clear: 0, cloud: 0.15, rain: 1, fog: 2, snow: 2, blow: 4, ice: 4.5, storm: 4 }

export interface Sample {
  lat: number
  lon: number
  /** metres from the start */
  at: number
  name?: string
  /** hourly forecast at this point (unix seconds) */
  hours?: Hourly
}

interface Hourly {
  time: number[]
  temp: number[]
  code: number[]
  precip: number[]
  snow: number[]
  wind: number[]
  gust: number[]
  vis: number[]
  isDay: number[]
}

export interface PointWx {
  time: number
  temp: number
  code: number
  precip: number
  snow: number
  wind: number
  gust: number
  vis: number
  isDay: boolean
  cond: Cond
}

// ── route ───────────────────────────────────────────────────────────

async function legViaWorker(a: Place, b: Place): Promise<DriveRoute[] | null> {
  const q = `flat=${a.lat.toFixed(5)}&flon=${a.lon.toFixed(5)}&tlat=${b.lat.toFixed(5)}&tlon=${b.lon.toFixed(5)}`
  const res = await fetch(`${getApiBase()}/api/route?${q}`, { headers: { Accept: 'application/json' } })
  if (!res.ok) return null
  const ct = res.headers.get('content-type') || ''
  if (!ct.includes('json')) return null
  const j = await res.json()
  if (Array.isArray(j.routes) && j.routes.length) return j.routes
  return j.route ? [j.route] : null
}

async function legViaOsrm(a: Place, b: Place): Promise<DriveRoute[] | null> {
  const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson&alternatives=true`
  const res = await fetch(url)
  if (!res.ok) return null
  const j = await res.json()
  const routes = (j.routes || []).slice(0, 3).map((r: { distance: number; duration: number; geometry: { coordinates: number[][] } }) => ({
    provider: 'osrm',
    distanceM: r.distance,
    durationS: r.duration,
    coords: r.geometry.coordinates.map(([lon, lat]) => [lat, lon] as LatLon),
  }))
  return routes.length ? routes : null
}

async function leg(a: Place, b: Place): Promise<DriveRoute[]> {
  let r: DriveRoute[] | null = null
  try {
    r = await legViaWorker(a, b)
  } catch {
    /* offline or dev server without the worker */
  }
  if (!r) {
    try {
      r = await legViaOsrm(a, b)
    } catch {
      /* fall through */
    }
  }
  if (!r) throw new Error(`Couldn't find a driving route from ${a.name} to ${b.name}.`)
  return r
}

/**
 * Route options for the trip, fastest first. A straight A→B trip can have up to three;
 * a trip with a stop joins the fastest way through each leg.
 */
export async function fetchDrives(points: Place[]): Promise<DriveRoute[]> {
  const legs = await Promise.all(points.slice(1).map((p, i) => leg(points[i], p)))
  if (legs.length === 1) return [...legs[0]].sort((x, y) => x.durationS - y.durationS)
  const fastest = legs.map((l) => [...l].sort((x, y) => x.durationS - y.durationS)[0])
  return [
    {
      provider: fastest[0].provider,
      distanceM: fastest.reduce((s, l) => s + l.distanceM, 0),
      durationS: fastest.reduce((s, l) => s + l.durationS, 0),
      coords: fastest.flatMap((l, i) => (i === 0 ? l.coords : l.coords.slice(1))),
    },
  ]
}

// ── geometry ───────────────────────────────────────────────────────────

export function haversine(a: LatLon, b: LatLon): number {
  const R = 6371000
  const toR = Math.PI / 180
  const dLat = (b[0] - a[0]) * toR
  const dLon = (b[1] - a[1]) * toR
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toR) * Math.cos(b[0] * toR) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** cumulative distance (m) at each coordinate, scaled so the last equals the route's distance */
export function cumulative(route: DriveRoute): number[] {
  const out = [0]
  for (let i = 1; i < route.coords.length; i++) out.push(out[i - 1] + haversine(route.coords[i - 1], route.coords[i]))
  const total = out[out.length - 1] || 1
  const k = route.distanceM > 0 ? route.distanceM / total : 1
  return out.map((d) => d * k)
}

/** Points along the route: start, end, and evenly spaced ones between (every ~25–60 km, at most 12). */
export function samplePoints(route: DriveRoute): Sample[] {
  const cum = cumulative(route)
  const total = cum[cum.length - 1]
  const n = Math.max(2, Math.min(12, Math.round(total / 30000) + 1))
  const out: Sample[] = []
  let j = 0
  for (let i = 0; i < n; i++) {
    const target = (total * i) / (n - 1)
    while (j < cum.length - 2 && cum[j + 1] < target) j++
    const span = cum[j + 1] - cum[j] || 1
    const f = Math.min(1, Math.max(0, (target - cum[j]) / span))
    const a = route.coords[j]
    const b = route.coords[Math.min(j + 1, route.coords.length - 1)]
    out.push({ lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, at: target })
  }
  return out
}

// ── weather ───────────────────────────────────────────────────────────

export async function fetchSampleWeather(samples: Sample[]): Promise<void> {
  const lat = samples.map((s) => s.lat.toFixed(3)).join(',')
  const lon = samples.map((s) => s.lon.toFixed(3)).join(',')
  const vars = 'temperature_2m,weather_code,precipitation,snowfall,wind_speed_10m,wind_gusts_10m,visibility,is_day'
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${vars}&forecast_days=4&timezone=GMT&timeformat=unixtime`
  const res = await fetch(url)
  if (!res.ok) throw new Error('The forecast for the route is unavailable right now.')
  const j = await res.json()
  const arr = Array.isArray(j) ? j : [j]
  arr.forEach((p: { hourly: Record<string, number[]> }, i: number) => {
    const h = p.hourly
    samples[i].hours = {
      time: h.time,
      temp: h.temperature_2m,
      code: h.weather_code,
      precip: h.precipitation,
      snow: h.snowfall,
      wind: h.wind_speed_10m,
      gust: h.wind_gusts_10m,
      vis: h.visibility,
      isDay: h.is_day,
    }
  })
}

export function classify(code: number, snow: number, gust: number, vis: number): Cond {
  if (code >= 95) return 'storm'
  if ([56, 57, 66, 67].includes(code)) return 'ice'
  const snowy = [71, 73, 75, 77, 85, 86].includes(code) || snow > 0.05
  if (snowy && gust >= 50) return 'blow'
  if (code === 45 || code === 48 || (Number.isFinite(vis) && vis < 1000)) return 'fog'
  if (snowy) return 'snow'
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return 'rain'
  if (code >= 2) return 'cloud'
  return 'clear'
}

/** Forecast at a sample for a moment (unix seconds), from the nearest hour */
export function wxAt(s: Sample, t: number): PointWx | null {
  const h = s.hours
  if (!h || !h.time.length) return null
  const i = Math.round((t - h.time[0]) / 3600)
  if (i < 0 || i >= h.time.length) return null
  const code = h.code[i] ?? 0
  const snow = h.snow[i] ?? 0
  const gust = h.gust[i] ?? 0
  const vis = h.vis[i] ?? NaN
  return {
    time: h.time[i],
    temp: h.temp[i],
    code,
    precip: h.precip[i] ?? 0,
    snow,
    wind: h.wind[i] ?? 0,
    gust,
    vis,
    isDay: h.isDay[i] === 1,
    cond: classify(code, snow, gust, vis),
  }
}

export interface TripLeg {
  sample: Sample
  eta: number
  wx: PointWx | null
}

export interface TripPlan {
  depart: number
  arrive: number
  legs: TripLeg[]
  score: number
  worst: TripLeg | null
  darkShare: number
}

export function planFor(route: DriveRoute, samples: Sample[], depart: number): TripPlan {
  const total = samples[samples.length - 1].at || 1
  const legs = samples.map((s) => {
    const eta = depart + (route.durationS * s.at) / total
    return { sample: s, eta, wx: wxAt(s, eta) }
  })
  let score = 0
  let worst: TripLeg | null = null
  let dark = 0
  for (const l of legs) {
    if (!l.wx) continue
    const c = COND_SCORE[l.wx.cond] + (l.wx.isDay ? 0 : 0.6) + (l.wx.gust >= 70 ? 1 : 0)
    score += c
    if (!l.wx.isDay) dark++
    if (!worst || (worst.wx && COND_SCORE[l.wx.cond] > COND_SCORE[worst.wx.cond])) worst = l
  }
  if (worst?.wx && COND_SCORE[worst.wx.cond] < 1) worst = null
  return { depart, arrive: depart + route.durationS, legs, score: score / legs.length, worst, darkShare: dark / legs.length }
}

/** Departures each hour for the next `hours` hours, starting from the next whole hour */
export function departures(from: number, hours = 12): number[] {
  const start = Math.ceil(from / 3600) * 3600
  return Array.from({ length: hours }, (_, i) => start + i * 3600)
}

export function bestDeparture(route: DriveRoute, samples: Sample[], options: number[]): TripPlan[] {
  return options.map((d) => planFor(route, samples, d)).filter((p) => p.legs.every((l) => l.wx))
}

// ── names ───────────────────────────────────────────────────────────

/** Name the in-between points one at a time (Nominatim allows one request a second). */
export async function nameSamples(samples: Sample[], onName: () => void, signal: AbortSignal): Promise<void> {
  for (let i = 1; i < samples.length - 1; i++) {
    if (signal.aborted) return
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?lat=${samples[i].lat}&lon=${samples[i].lon}&format=json&zoom=12`
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal })
      if (res.ok) {
        const j = await res.json()
        const a = j.address || {}
        samples[i].name = a.city || a.town || a.village || a.hamlet || a.municipality || a.county || undefined
        onName()
      }
    } catch {
      if (signal.aborted) return
    }
    await new Promise((r) => setTimeout(r, 1100))
  }
}

// ── recent trips ───────────────────────────────────────────────────────────

const RECENT_KEY = 'solara-travel-recent'

export interface RecentTrip {
  from: Place
  stop?: Place | null
  to: Place
  durationS: number
}

export function loadRecent(): RecentTrip[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    if (!Array.isArray(v)) return []
    // trips saved before "Your location" existed carry raw coordinates as the name
    const fix = (p: Place | null | undefined) =>
      p && /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(p.name.trim()) ? { ...p, name: 'Your location', label: 'Your location' } : p
    return v.slice(0, 5).map((t: RecentTrip) => ({ ...t, from: fix(t.from)!, stop: fix(t.stop) ?? null, to: fix(t.to)! }))
  } catch {
    return []
  }
}

export function saveRecent(t: RecentTrip): void {
  try {
    const key = (r: RecentTrip) => `${r.from.label}|${r.stop?.label ?? ''}|${r.to.label}`
    const list = [t, ...loadRecent().filter((r) => key(r) !== key(t))].slice(0, 5)
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    /* storage unavailable */
  }
}

export function fmtDuration(s: number): string {
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

export function fmtClock(t: number, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Date(t * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...opts })
}
