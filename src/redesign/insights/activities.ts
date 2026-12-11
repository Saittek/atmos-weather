import type { WeatherData } from '../../api/types'
import { FREEZING_CODES, hoursAround, type Hour } from './hours'
import { windChill } from './winter'

export interface Activity {
  id: string
  name: string
  emoji: string
  /** Score one hour 0–100 (0 = no go) */
  score: (h: Hour) => number
  /** Needs daylight */
  daylight?: boolean
  /** Minimum window in hours */
  span: number
}

const clamp = (v: number) => Math.max(0, Math.min(100, v))

/** Comfort around an ideal "feels like" temperature (°C) with a tolerance band */
function comfort(feels: number, ideal: number, band: number) {
  return clamp(100 - (Math.abs(feels - ideal) / band) * 50)
}

function wetPenalty(h: Hour) {
  if (FREEZING_CODES.has(h.code)) return 100
  return h.pop >= 70 ? 60 : h.pop >= 40 ? 35 : h.pop >= 20 ? 12 : 0
}

export const ACTIVITIES: Activity[] = [
  {
    id: 'walk',
    name: 'Dog walk',
    emoji: '🐕',
    span: 1,
    score: (h) => clamp(comfort(windChill(h.temp, h.wind), 12, 22) - wetPenalty(h) - Math.max(0, h.wind - 25)),
  },
  {
    id: 'run',
    name: 'Run',
    emoji: '🏃',
    span: 1,
    score: (h) => clamp(comfort(windChill(h.temp, h.wind), 8, 16) - wetPenalty(h) - Math.max(0, h.wind - 20) * 1.5),
  },
  {
    id: 'bike',
    name: 'Bike ride',
    emoji: '🚲',
    daylight: true,
    span: 2,
    score: (h) => clamp(comfort(h.feels, 18, 12) - wetPenalty(h) * 1.3 - Math.max(0, h.wind - 15) * 2),
  },
  {
    id: 'rink',
    name: 'Outdoor rink',
    emoji: '⛸️',
    span: 2,
    // Ice stays good well below zero; colder than about -25 wind chill is no fun
    score: (h) => (h.temp > 0 ? 0 : clamp(comfort(windChill(h.temp, h.wind), -8, 14) - wetPenalty(h) - Math.max(0, h.wind - 20) * 2)),
  },
  {
    id: 'icefish',
    name: 'Ice fishing',
    emoji: '🎣',
    daylight: true,
    span: 3,
    score: (h) => (h.temp > 2 ? 0 : clamp(comfort(windChill(h.temp, h.wind), -6, 16) - wetPenalty(h) - Math.max(0, h.wind - 15) * 2.5)),
  },
  {
    id: 'golf',
    name: 'Golf',
    emoji: '⛳',
    daylight: true,
    span: 4,
    score: (h) => (h.temp < 6 ? 0 : clamp(comfort(h.feels, 22, 10) - wetPenalty(h) * 1.5 - Math.max(0, h.wind - 20) * 2)),
  },
  {
    id: 'patio',
    name: 'Patio',
    emoji: '☕',
    span: 2,
    score: (h) => (h.temp < 10 ? 0 : clamp(comfort(h.feels, 23, 8) - wetPenalty(h) * 1.5 - Math.max(0, h.wind - 15) * 2)),
  },
  {
    id: 'yard',
    name: 'Yard work',
    emoji: '🌿',
    daylight: true,
    span: 2,
    score: (h) => (h.temp < 2 ? 0 : clamp(comfort(h.feels, 17, 12) - wetPenalty(h) * 1.4 - Math.max(0, h.wind - 25))),
  },
  {
    id: 'shovel',
    name: 'Shovel snow',
    emoji: '❄️',
    span: 1,
    score: (h) => clamp(comfort(windChill(h.temp, h.wind), -5, 16) - (h.snow > 0.2 ? 40 : 0) - Math.max(0, h.wind - 25)),
  },
]

export const DEFAULT_ACTIVITIES = ['walk', 'rink', 'shovel']

export interface BestWindow {
  activity: Activity
  start: Hour
  end: Hour
  score: number
  /** "1–2:30 PM · -9°, light wind" style reason */
  reason: string
  verdict: 'great' | 'good' | 'ok' | 'poor'
}

function windWord(kmh: number) {
  return kmh < 10 ? 'calm' : kmh < 20 ? 'light wind' : kmh < 35 ? 'breezy' : 'windy'
}

/** Best window from now until 10 PM today (or tomorrow when it's late) */
export function bestWindow(w: WeatherData, a: Activity, fmt: (c: number) => string, now = Date.now()): BestWindow | null {
  const d = new Date(now)
  const late = d.getHours() >= 20
  const end = new Date(now)
  if (late) end.setDate(end.getDate() + 1)
  end.setHours(22, 0, 0, 0)
  const startAt = late ? new Date(end.getTime() - 16 * 3600_000).getTime() : now
  const hours = hoursAround(w, Math.ceil((end.getTime() - now) / 3600_000) + 1, 0, now).filter(
    (h) => h.ms >= startAt - 1800_000 && h.ms <= end.getTime() && (!a.daylight || h.isDay),
  )
  if (hours.length < a.span) return null
  let best: { k: number; s: number } | null = null
  for (let k = 0; k + a.span <= hours.length; k++) {
    const win = hours.slice(k, k + a.span)
    // Windows must be consecutive hours
    if (win[win.length - 1].ms - win[0].ms > (a.span - 1) * 3600_000 + 60_000) continue
    const s = Math.min(...win.map(a.score)) * 0.6 + (win.reduce((x, h) => x + a.score(h), 0) / win.length) * 0.4
    if (!best || s > best.s + 0.5) best = { k, s }
  }
  if (!best) return null
  const win = hours.slice(best.k, best.k + a.span)
  const mid = win[Math.floor(win.length / 2)]
  const verdict: BestWindow['verdict'] = best.s >= 75 ? 'great' : best.s >= 55 ? 'good' : best.s >= 35 ? 'ok' : 'poor'
  const endHour = new Date(win[win.length - 1].ms + 3600_000)
  const endLabel = endHour.toLocaleTimeString(undefined, { hour: 'numeric', minute: endHour.getMinutes() ? '2-digit' : undefined })
  const startLabel = new Date(win[0].ms).toLocaleTimeString(undefined, { hour: 'numeric' })
  const dayPrefix = new Date(win[0].ms).toDateString() !== d.toDateString() ? 'Tomorrow ' : ''
  return {
    activity: a,
    start: win[0],
    end: win[win.length - 1],
    score: Math.round(best.s),
    verdict,
    reason: `${dayPrefix}${startLabel}–${endLabel} · ${fmt(mid.temp)}, ${windWord(mid.wind)}${mid.pop >= 30 ? `, ${Math.round(mid.pop)}% precip` : ''}`,
  }
}
