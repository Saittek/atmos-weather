import type { WeatherData } from '../../api/types'
import { formatHour, parseWeatherLocal } from '../../utils/format'

/** One forecast hour with the fields the insights use (units: °C, km/h, mm, cm, m). */
export interface Hour {
  i: number
  ms: number
  iso: string
  label: string
  temp: number
  feels: number
  dew: number | null
  wind: number
  gust: number
  pop: number
  precip: number
  snow: number
  code: number
  cloud: number
  vis: number | null
  isDay: boolean
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const opt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Hours from `fromMs - backHours` to `fromMs + aheadHours`. */
export function hoursAround(w: WeatherData, aheadHours = 24, backHours = 0, fromMs = Date.now()): Hour[] {
  const h = w.hourly
  if (!h?.time?.length) return []
  const out: Hour[] = []
  for (let i = 0; i < h.time.length; i++) {
    const ms = parseWeatherLocal(h.time[i], w.timezone)
    if (ms < fromMs - (backHours + 1) * 3600_000) continue
    if (ms > fromMs + aheadHours * 3600_000) break
    out.push({
      i,
      ms,
      iso: h.time[i],
      label: formatHour(h.time[i], w.timezone),
      temp: num(h.temperature_2m?.[i]),
      feels: num(h.apparent_temperature?.[i], num(h.temperature_2m?.[i])),
      dew: opt(h.dew_point_2m?.[i]),
      wind: num(h.wind_speed_10m?.[i]),
      gust: num(h.wind_gusts_10m?.[i], num(h.wind_speed_10m?.[i])),
      pop: num(h.precipitation_probability?.[i]),
      precip: num(h.precipitation?.[i]),
      snow: num(h.snowfall?.[i]),
      code: num(h.weather_code?.[i]),
      cloud: num(h.cloud_cover?.[i], 50),
      vis: opt(h.visibility?.[i]),
      isDay: h.is_day?.[i] === 1,
    })
  }
  return out
}

export const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86])
export const FREEZING_CODES = new Set([56, 57, 66, 67])
export const WET_CODES = new Set([51, 53, 55, 61, 63, 65, 80, 81, 82])

/** "around 7 PM", or "now" when it's this hour */
export function whenLabel(hour: Hour, now = Date.now()): string {
  if (hour.ms <= now + 30 * 60_000) return 'now'
  return `around ${hour.label}`
}

/** "tonight", "tomorrow morning"… for an hour relative to now (device time) */
export function partOfDay(ms: number, now = Date.now()): string {
  const d = new Date(ms)
  const today = new Date(now)
  const sameDay = d.toDateString() === today.toDateString()
  const tomorrow = new Date(now + 86400_000).toDateString() === d.toDateString()
  const h = d.getHours()
  const part = h < 5 ? 'overnight' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'tonight'
  if (sameDay) return part === 'overnight' ? 'overnight' : part === 'tonight' ? 'tonight' : `this ${part}`
  if (tomorrow) return h < 5 ? 'overnight' : part === 'tonight' ? 'tomorrow night' : `tomorrow ${part}`
  return d.toLocaleDateString(undefined, { weekday: 'long' })
}
