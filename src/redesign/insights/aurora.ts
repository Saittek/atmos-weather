/**
 * Northern lights chance tonight: NOAA SWPC's 3-day Kp forecast, the place's geomagnetic latitude,
 * darkness and cloud cover from the forecast.
 */
import type { WeatherData } from '../../api/types'
import { hoursAround } from './hours'
import { sunTimes } from '../special/sunPhase'

/** The sky has to be properly dark to see the aurora: skip twilight around sunset and sunrise */
const TWILIGHT_MS = 90 * 60_000
function trulyDark(w: WeatherData, ms: number): boolean {
  const s = sunTimes(w, ms)
  if (!s) return true
  return ms >= s.set + TWILIGHT_MS || ms <= s.rise - TWILIGHT_MS
}

export interface KpForecastRow {
  ms: number
  kp: number
}

let kpCache: { at: number; rows: KpForecastRow[] } | null = null

export async function fetchKpForecast(): Promise<KpForecastRow[]> {
  if (kpCache && Date.now() - kpCache.at < 60 * 60_000) return kpCache.rows
  const res = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', {
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`kp ${res.status}`)
  const data = (await res.json()) as unknown
  const rows: KpForecastRow[] = []
  if (Array.isArray(data)) {
    for (const r of data) {
      // Either [time_tag, kp, observed, scale] rows (first row is a header) or objects
      let t: unknown
      let k: unknown
      if (Array.isArray(r)) {
        t = r[0]
        k = r[1]
      } else if (r && typeof r === 'object') {
        const o = r as Record<string, unknown>
        t = o.time_tag
        k = o.kp ?? o.Kp
      }
      const ms = Date.parse(`${String(t).replace(' ', 'T')}${/Z|[+-]\d\d:?\d\d$/.test(String(t)) ? '' : 'Z'}`)
      const kp = Number(k)
      if (Number.isFinite(ms) && Number.isFinite(kp)) rows.push({ ms, kp })
    }
  }
  kpCache = { at: Date.now(), rows }
  return rows
}

/** Approximate geomagnetic latitude (dipole model, 2025 pole near 80.8°N, 72.6°W) */
export function geomagneticLat(lat: number, lon: number): number {
  const r = Math.PI / 180
  const pLat = 80.8 * r
  const pLon = -72.6 * r
  const s = Math.sin(lat * r) * Math.sin(pLat) + Math.cos(lat * r) * Math.cos(pLat) * Math.cos(lon * r - pLon)
  return Math.asin(Math.max(-1, Math.min(1, s))) / r
}

/** Kp needed for the aurora to show up overhead-to-low-on-the-horizon at a geomagnetic latitude */
export function kpNeeded(magLat: number): number {
  // Edge of the auroral oval ≈ 66.5° − 2° per Kp unit; it can be seen low on the northern horizon
  // about 2° further south of that edge
  return Math.max(0, (66.5 - Math.abs(magLat) - 2) / 2)
}

export interface AuroraChance {
  level: 'none' | 'low' | 'possible' | 'good' | 'great'
  kp: number
  needed: number
  bestMs: number | null
  clouds: number | null
  title: string
  detail: string
}

/** Tonight (dark hours over the next ~18 h) */
export function auroraTonight(w: WeatherData, lat: number, lon: number, kp: KpForecastRow[], now = Date.now()): AuroraChance {
  const magLat = geomagneticLat(lat, lon)
  const needed = kpNeeded(magLat)
  const dark = hoursAround(w, 18, 0, now).filter((h) => !h.isDay && trulyDark(w, h.ms))
  const none: AuroraChance = { level: 'none', kp: 0, needed, bestMs: null, clouds: null, title: '', detail: '' }
  if (!dark.length || lat < 0) return none

  let best: { ms: number; kp: number; cloud: number; score: number } | null = null
  for (const h of dark) {
    // Kp forecast is in 3-hour blocks
    const block = kp.find((r) => h.ms >= r.ms && h.ms < r.ms + 3 * 3600_000)
    if (!block) continue
    const local = new Date(h.ms).getHours()
    const midnightBonus = local >= 21 || local <= 2 ? 0.4 : 0
    const score = block.kp - needed + midnightBonus - h.cloud / 50
    if (!best || score > best.score) best = { ms: h.ms, kp: block.kp, cloud: h.cloud, score }
  }
  if (!best) return none
  const margin = best.kp - needed
  const clear = best.cloud <= 40
  let level: AuroraChance['level'] =
    margin >= 2 ? 'great' : margin >= 1 ? 'good' : margin >= 0 ? 'possible' : margin >= -1 ? 'low' : 'none'
  if (!clear && level !== 'none') level = best.cloud >= 85 ? 'none' : level === 'great' ? 'possible' : 'low'
  const when = new Date(best.ms).toLocaleTimeString(undefined, { hour: 'numeric' })
  const sky = best.cloud <= 20 ? 'clear skies' : best.cloud <= 40 ? 'mostly clear skies' : best.cloud <= 70 ? 'some clouds in the way' : 'clouds likely blocking the view'
  const words: Record<AuroraChance['level'], string> = {
    great: 'Northern lights likely tonight',
    good: 'Good chance of northern lights tonight',
    possible: 'Northern lights possible tonight',
    low: 'Small chance of northern lights tonight',
    none: '',
  }
  return {
    level,
    kp: best.kp,
    needed,
    bestMs: best.ms,
    clouds: best.cloud,
    title: words[level],
    detail:
      level === 'none'
        ? ''
        : `Best around ${when}, Kp ${best.kp.toFixed(1)} with ${sky}. Look north, away from city lights.`,
  }
}
