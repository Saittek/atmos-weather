/**
 * Drive check: weather along a driving route at the time you'd pass each stretch.
 * Route from OSRM (OpenStreetMap routing); forecasts from Open-Meteo for points along it.
 */
import { FREEZING_CODES, SNOW_CODES } from './hours'

export interface TripPoint {
  km: number
  lat: number
  lon: number
  etaMs: number
  temp: number
  wind: number
  gust: number
  snow: number
  precip: number
  code: number
  vis: number | null
  risk: 'ok' | 'caution' | 'danger'
  flags: string[]
}

export interface TripResult {
  km: number
  minutes: number
  straightLine: boolean
  points: TripPoint[]
  worst: TripPoint | null
  summary: string
}

function haversineKm(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180
  const dLat = (b[1] - a[1]) * r
  const dLon = (b[0] - a[0]) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

async function route(from: { lat: number; lon: number }, to: { lat: number; lon: number }) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=simplified&geometries=geojson`
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000) })
    if (!res.ok) throw new Error('route')
    const j = (await res.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }
    const r = j.routes?.[0]
    if (!r?.geometry?.coordinates?.length) throw new Error('route')
    return { coords: r.geometry.coordinates, km: r.distance / 1000, minutes: r.duration / 60, straight: false }
  } catch {
    // Fallback: straight line at highway speed (~90 km/h with stops)
    const coords: [number, number][] = [[from.lon, from.lat], [to.lon, to.lat]]
    const km = haversineKm(coords[0], coords[1]) * 1.2
    return { coords, km, minutes: (km / 90) * 60, straight: true }
  }
}

/** Points every ~`stepKm` along the line, including both ends (max 14) */
function sample(coords: [number, number][], stepKm: number) {
  const cum: number[] = [0]
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversineKm(coords[i - 1], coords[i]))
  const total = cum[cum.length - 1] || 1
  const n = Math.min(13, Math.max(1, Math.round(total / stepKm)))
  const out: { km: number; lat: number; lon: number }[] = []
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n
    let i = cum.findIndex((c) => c >= d)
    if (i <= 0) i = 1
    const seg = cum[i] - cum[i - 1] || 1
    const f = Math.min(1, Math.max(0, (d - cum[i - 1]) / seg))
    const a = coords[i - 1]
    const b = coords[i] ?? a
    out.push({ km: d, lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f })
  }
  return { points: out, total }
}

type Hourly = { time: number[]; temperature_2m: number[]; wind_speed_10m: number[]; wind_gusts_10m: number[]; snowfall: number[]; precipitation: number[]; weather_code: number[]; visibility?: number[] }

function judge(p: Omit<TripPoint, 'risk' | 'flags'>, prevSnow: number): { risk: TripPoint['risk']; flags: string[] } {
  const flags: string[] = []
  let risk: TripPoint['risk'] = 'ok'
  const bump = (r: TripPoint['risk']) => {
    if (r === 'danger' || (r === 'caution' && risk === 'ok')) risk = r
  }
  if (FREEZING_CODES.has(p.code)) {
    flags.push('Freezing rain')
    bump('danger')
  }
  const snowing = SNOW_CODES.has(p.code) || p.snow >= 0.1
  if (p.temp <= -2 && (p.wind >= 30 || p.gust >= 45) && (snowing || prevSnow >= 1)) {
    const whiteout = p.gust >= 60 || (p.vis != null && p.vis < 400)
    flags.push(whiteout ? 'Whiteout risk' : 'Blowing snow')
    bump(whiteout ? 'danger' : 'caution')
  }
  if (p.snow >= 1) {
    flags.push('Heavy snow')
    bump('danger')
  } else if (snowing) {
    flags.push('Snow')
    bump('caution')
  }
  if (p.temp > -3 && p.temp < 2 && p.precip >= 0.1 && !FREEZING_CODES.has(p.code)) {
    flags.push('Slippery roads')
    bump('caution')
  }
  if (p.vis != null && p.vis < 1000 && !flags.includes('Whiteout risk')) {
    flags.push('Low visibility')
    bump(p.vis < 300 ? 'danger' : 'caution')
  }
  if (p.gust >= 70) {
    flags.push('Strong gusts')
    bump('caution')
  }
  if (p.temp <= -30) flags.push('Extreme cold, pack a winter kit')
  return { risk, flags }
}

export async function checkDrive(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  departMs: number,
): Promise<TripResult> {
  const r = await route(from, to)
  const { points } = sample(r.coords, 40)
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(3)).join(','),
    longitude: points.map((p) => p.lon.toFixed(3)).join(','),
    hourly: 'temperature_2m,wind_speed_10m,wind_gusts_10m,snowfall,precipitation,weather_code,visibility',
    forecast_days: '3',
    past_days: '1',
    timeformat: 'unixtime',
    timezone: 'GMT',
  })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error('Could not load the forecast along the route')
  const j = (await res.json()) as { hourly: Hourly } | { hourly: Hourly }[]
  const arr = Array.isArray(j) ? j : [j]

  const out: TripPoint[] = points.map((p, k) => {
    const h = arr[k]?.hourly ?? arr[0].hourly
    const eta = departMs + (p.km / r.km) * r.minutes * 60_000
    let i = h.time.findIndex((ts) => ts * 1000 > eta - 1800_000)
    if (i < 0) i = h.time.length - 1
    const prevSnow = h.snowfall.slice(Math.max(0, i - 12), i).reduce((s, x) => s + (x ?? 0), 0)
    const base = {
      km: p.km * (r.km / (points[points.length - 1].km || 1)),
      lat: p.lat,
      lon: p.lon,
      etaMs: eta,
      temp: h.temperature_2m[i],
      wind: h.wind_speed_10m[i],
      gust: h.wind_gusts_10m[i] ?? h.wind_speed_10m[i],
      snow: h.snowfall[i] ?? 0,
      precip: h.precipitation[i] ?? 0,
      code: h.weather_code[i],
      vis: h.visibility?.[i] ?? null,
    }
    return { ...base, ...judge(base, prevSnow) }
  })

  const rank = { ok: 0, caution: 1, danger: 2 }
  const worst = out.reduce<TripPoint | null>((a, p) => (!a || rank[p.risk] > rank[a.risk] ? p : a), null)
  const bad = out.filter((p) => p.risk !== 'ok')
  const summary =
    !worst || worst.risk === 'ok'
      ? 'Looks good the whole way.'
      : `${worst.risk === 'danger' ? 'Rough' : 'Some tricky'} driving around km ${Math.round(worst.km)}: ${worst.flags[0].toLowerCase()}${
          bad.length > 1 ? `, plus ${bad.length - 1} more stretch${bad.length > 2 ? 'es' : ''} to watch` : ''
        }.`
  return { km: r.km, minutes: r.minutes, straightLine: r.straight, points: out, worst, summary }
}
