/**
 * Accuracy scoreboard (how close past forecasts came) and a weather almanac (season / year totals).
 * Forecasts are logged on this device; "what actually happened" comes from Open-Meteo's
 * best estimate for past days (station and radar corrected model analysis).
 */
import type { WeatherData } from '../../api/types'

const LOG_KEY = 'solara-forecast-log-v1'
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive'
const FORECAST = 'https://api.open-meteo.com/v1/forecast'

interface Logged {
  hi: number
  lo: number
  precip: number
  snow: number
  src: string
  issued: string
}
/** place → target date → lead days ("1","2","3") → forecast */
type Log = Record<string, Record<string, Record<string, Logged>>>

const placeKey = (lat: number, lon: number) => `${lat.toFixed(2)},${lon.toFixed(2)}`

function readLog(): Log {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) || '{}') as Log
  } catch {
    return {}
  }
}
function writeLog(log: Log) {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(log))
  } catch {
    /* storage full / private mode */
  }
}

function sourceName(w: WeatherData): string {
  const p = (w as { solara_source?: { provider?: string } }).solara_source?.provider ?? ''
  if (/eccc|gem/i.test(p)) return 'Environment Canada'
  if (/open-meteo/i.test(p)) return 'Open-Meteo'
  return 'Google'
}

/** Remember the first forecast we saw for each of the next 3 days (once per day) */
export function logForecast(w: WeatherData, lat: number, lon: number) {
  const d = w.daily
  if (!d?.time?.length) return
  const today = d.time[0]
  const log = readLog()
  const key = placeKey(lat, lon)
  const place = (log[key] ??= {})
  for (let i = 1; i <= 3 && i < d.time.length; i++) {
    const target = d.time[i]
    const slot = (place[target] ??= {})
    const lead = String(i)
    if (slot[lead]) continue
    const hi = d.temperature_2m_max?.[i]
    const lo = d.temperature_2m_min?.[i]
    if (hi == null || lo == null) continue
    slot[lead] = {
      hi,
      lo,
      precip: d.precipitation_sum?.[i] ?? 0,
      snow: d.snowfall_sum?.[i] ?? 0,
      src: sourceName(w),
      issued: today,
    }
  }
  // Keep about 45 days per place
  const cutoff = new Date(Date.now() - 45 * 86400_000).toISOString().slice(0, 10)
  for (const t of Object.keys(place)) if (t < cutoff) delete place[t]
  writeLog(log)
}

export interface DayActual {
  date: string
  hi: number
  lo: number
  precip: number
  snow: number
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`${res.status}`)
  return (await res.json()) as T
}

type DailyResp = { daily?: { time: string[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[]; precipitation_sum: (number | null)[]; snowfall_sum: (number | null)[] } }

function toDays(j: DailyResp): DayActual[] {
  const d = j.daily
  if (!d?.time) return []
  return d.time
    .map((date, i) => ({
      date,
      hi: d.temperature_2m_max[i] ?? NaN,
      lo: d.temperature_2m_min[i] ?? NaN,
      precip: d.precipitation_sum[i] ?? 0,
      snow: d.snowfall_sum[i] ?? 0,
    }))
    .filter((x) => Number.isFinite(x.hi) && Number.isFinite(x.lo))
}

const DAILY = 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum'

/** Recent past days (best estimate), newest last, excluding today */
export async function fetchRecentActuals(lat: number, lon: number, days = 14): Promise<DayActual[]> {
  const p = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    daily: DAILY,
    past_days: String(days),
    forecast_days: '1',
    timezone: 'auto',
  })
  const all = toDays(await getJson<DailyResp>(`${FORECAST}?${p}`))
  return all.slice(0, -1)
}

export interface Scoreboard {
  yesterday: { date: string; forecastHi: number; actualHi: number; forecastLo: number; actualLo: number; src: string } | null
  /** Average miss on highs and lows (°C), one-day-ahead forecasts */
  avgError: number | null
  /** Share of days within 2 °C */
  within2: number | null
  days: number
  bySource: { src: string; avgError: number; days: number }[]
}

export function scoreForecasts(lat: number, lon: number, actuals: DayActual[]): Scoreboard {
  const place = readLog()[placeKey(lat, lon)] ?? {}
  const rows: { date: string; f: Logged; a: DayActual; err: number }[] = []
  for (const a of actuals) {
    const f = place[a.date]?.['1']
    if (!f) continue
    const err = (Math.abs(f.hi - a.hi) + Math.abs(f.lo - a.lo)) / 2
    rows.push({ date: a.date, f, a, err })
  }
  const y = rows[rows.length - 1]
  const yesterdayDate = actuals[actuals.length - 1]?.date
  const bySrc = new Map<string, number[]>()
  for (const r of rows) bySrc.set(r.f.src, [...(bySrc.get(r.f.src) ?? []), r.err])
  return {
    yesterday:
      y && y.date === yesterdayDate
        ? { date: y.date, forecastHi: y.f.hi, actualHi: y.a.hi, forecastLo: y.f.lo, actualLo: y.a.lo, src: y.f.src }
        : null,
    avgError: rows.length ? rows.reduce((s, r) => s + r.err, 0) / rows.length : null,
    within2: rows.length ? rows.filter((r) => Math.abs(r.f.hi - r.a.hi) <= 2).length / rows.length : null,
    days: rows.length,
    bySource: [...bySrc.entries()].map(([src, e]) => ({ src, avgError: e.reduce((s, x) => s + x, 0) / e.length, days: e.length })),
  }
}

/* ---------- Almanac ---------- */

export interface Almanac {
  label: string
  from: string
  to: string
  coldest: DayActual | null
  warmest: DayActual | null
  snowTotal: number
  precipTotal: number
  firstSnow: string | null
  daysBelowMinus20: number
  daysAbove30: number
  /** Consecutive days up to yesterday with a high below 0 °C */
  freezeStreak: number
  snowiestDay: DayActual | null
  days: DayActual[]
}

const almanacCache = new Map<string, { at: number; data: Almanac }>()

/** "season" = winter season since Aug 1 (or the year so far); "year" = Jan 1 to yesterday */
export async function fetchAlmanac(lat: number, lon: number, kind: 'season' | 'year', now = new Date()): Promise<Almanac> {
  const key = `${placeKey(lat, lon)}:${kind}:${now.toISOString().slice(0, 10)}`
  const hit = almanacCache.get(key)
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.data
  const y = now.getFullYear()
  const seasonStart = now.getMonth() >= 7 ? `${y}-08-01` : `${y - 1}-08-01`
  const from = kind === 'year' ? `${y}-01-01` : seasonStart
  const yesterday = new Date(now.getTime() - 86400_000).toISOString().slice(0, 10)
  // The archive lags a few days; fill the gap from recent past days
  const archiveEnd = new Date(now.getTime() - 6 * 86400_000).toISOString().slice(0, 10)
  const p = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    start_date: from,
    end_date: archiveEnd < from ? from : archiveEnd,
    daily: DAILY,
    timezone: 'auto',
  })
  const [archive, recent] = await Promise.all([
    getJson<DailyResp>(`${ARCHIVE}?${p}`).then(toDays).catch(() => [] as DayActual[]),
    fetchRecentActuals(lat, lon, 10).catch(() => [] as DayActual[]),
  ])
  const byDate = new Map<string, DayActual>()
  for (const d of archive) byDate.set(d.date, d)
  for (const d of recent) if (!byDate.has(d.date)) byDate.set(d.date, d)
  const days = [...byDate.values()].filter((d) => d.date >= from && d.date <= yesterday).sort((a, b) => a.date.localeCompare(b.date))

  let streak = 0
  for (let i = days.length - 1; i >= 0 && days[i].hi < 0; i--) streak++
  const data: Almanac = {
    label: kind === 'year' ? `${y} so far` : `This season (since ${new Date(`${from}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})`,
    from,
    to: yesterday,
    coldest: days.reduce<DayActual | null>((a, d) => (!a || d.lo < a.lo ? d : a), null),
    warmest: days.reduce<DayActual | null>((a, d) => (!a || d.hi > a.hi ? d : a), null),
    snowTotal: days.reduce((s, d) => s + d.snow, 0),
    precipTotal: days.reduce((s, d) => s + d.precip, 0),
    firstSnow: days.find((d) => d.snow >= 1)?.date ?? null,
    daysBelowMinus20: days.filter((d) => d.lo <= -20).length,
    daysAbove30: days.filter((d) => d.hi >= 30).length,
    freezeStreak: streak,
    snowiestDay: days.reduce<DayActual | null>((a, d) => (d.snow > 0 && (!a || d.snow > a.snow) ? d : a), null),
    days,
  }
  almanacCache.set(key, { at: Date.now(), data })
  return data
}
