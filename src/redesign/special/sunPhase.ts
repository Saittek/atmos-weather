/**
 * Where the sun is for a place right now (or at any moment): drives the dawn / golden-hour / dusk
 * sky colours, the golden-hour chip, the solstice notes and the New Year's Eve fireworks.
 */
import type { WeatherData } from '../../api/types'
import { formatTime, parseWeatherLocal } from '../../utils/format'

export type SunPhase = 'day' | 'night' | 'dawn' | 'morning' | 'golden' | 'dusk'

const MIN = 60_000

/** Sunrise and sunset (epoch ms) for the day closest to `ms`, or null in polar day/night */
export function sunTimes(w: WeatherData, ms: number): { rise: number; set: number; riseIso: string; setIso: string } | null {
  const d = w.daily
  let best: { rise: number; set: number; riseIso: string; setIso: string } | null = null
  let bestGap = Infinity
  for (let i = 0; i < d.time.length; i++) {
    const riseIso = d.sunrise?.[i]
    const setIso = d.sunset?.[i]
    if (!riseIso || !setIso) continue
    const rise = parseWeatherLocal(riseIso, w.timezone)
    const set = parseWeatherLocal(setIso, w.timezone)
    if (!Number.isFinite(rise) || !Number.isFinite(set) || set <= rise) continue
    const gap = Math.abs(ms - (rise + set) / 2)
    if (gap < bestGap) {
      bestGap = gap
      best = { rise, set, riseIso, setIso }
    }
  }
  return best
}

export function sunPhaseAt(w: WeatherData, ms: number, isDayFallback: boolean): SunPhase {
  const s = sunTimes(w, ms)
  if (!s) return isDayFallback ? 'day' : 'night'
  const { rise, set } = s
  if (ms >= rise - 45 * MIN && ms <= rise + 20 * MIN) return 'dawn'
  if (ms > rise + 20 * MIN && ms <= rise + 75 * MIN) return 'morning'
  if (ms >= set - 65 * MIN && ms < set - 5 * MIN) return 'golden'
  if (ms >= set - 5 * MIN && ms <= set + 40 * MIN) return 'dusk'
  if (ms > rise && ms < set) return 'day'
  return 'night'
}

/** "Golden hour in 20 min" / "Golden hour now" — only worth saying under a mostly open sky */
export function goldenHourNote(w: WeatherData, now = Date.now()): { text: string; startsAt: number; sunset: string } | null {
  const s = sunTimes(w, now)
  if (!s) return null
  const start = s.set - 60 * MIN
  const sunset = formatTime(s.setIso, w.timezone)
  if (now >= start && now < s.set) return { text: `Golden hour now · sunset at ${sunset}`, startsAt: start, sunset }
  if (now < start && start - now <= 90 * MIN) {
    const mins = Math.max(1, Math.round((start - now) / MIN))
    const when = mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`
    return { text: `Golden hour in ${when} · sunset at ${sunset}`, startsAt: start, sunset }
  }
  if (now >= s.rise && now < s.rise + 60 * MIN) return { text: 'Morning golden hour', startsAt: s.rise, sunset }
  return null
}

/* ---------- Local calendar in the place's own time zone ---------- */

export function localParts(ms: number, timeZone?: string): { y: number; m: number; d: number; h: number; min: number } {
  try {
    const p = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(new Date(ms))
    const n = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0)
    return { y: n('year'), m: n('month'), d: n('day'), h: n('hour') % 24, min: n('minute') }
  } catch {
    const x = new Date(ms)
    return { y: x.getFullYear(), m: x.getMonth() + 1, d: x.getDate(), h: x.getHours(), min: x.getMinutes() }
  }
}

/* ---------- Solstices and equinoxes (Meeus, Astronomical Algorithms ch. 27; good to ~20 min) ---------- */

export type SeasonEvent = 'march-equinox' | 'june-solstice' | 'september-equinox' | 'december-solstice'

export function seasonEvents(year: number): Record<SeasonEvent, number> {
  const Y = (year - 2000) / 1000
  const jde = [
    2451623.80984 + 365242.37404 * Y + 0.05169 * Y ** 2 - 0.00411 * Y ** 3 - 0.00057 * Y ** 4,
    2451716.56767 + 365241.62603 * Y + 0.00325 * Y ** 2 + 0.00888 * Y ** 3 - 0.0003 * Y ** 4,
    2451810.21715 + 365242.01767 * Y - 0.11575 * Y ** 2 + 0.00337 * Y ** 3 + 0.00078 * Y ** 4,
    2451900.05952 + 365242.74049 * Y - 0.06223 * Y ** 2 - 0.00823 * Y ** 3 + 0.00032 * Y ** 4,
  ]
  // JDE (terrestrial time) → Unix ms; TT is ~69 s ahead of UTC
  const ms = jde.map((j) => (j - 2440587.5) * 86400_000 - 69_000)
  return { 'march-equinox': ms[0], 'june-solstice': ms[1], 'september-equinox': ms[2], 'december-solstice': ms[3] }
}

/** A solstice or equinox falling on today's date in the place's time zone */
export function seasonEventToday(w: WeatherData, now = Date.now()): { kind: SeasonEvent; text: string } | null {
  const today = localParts(now, w.timezone)
  const ev = seasonEvents(today.y)
  const south = w.latitude < 0
  for (const kind of Object.keys(ev) as SeasonEvent[]) {
    const p = localParts(ev[kind], w.timezone)
    if (p.y !== today.y || p.m !== today.m || p.d !== today.d) continue
    const dayLen = w.daily.daylight_duration?.[0]
    const len = dayLen ? ` · ${Math.floor(dayLen / 3600)} h ${Math.round((dayLen % 3600) / 60)} min of daylight` : ''
    const longest = (kind === 'june-solstice') !== south
    if (kind === 'june-solstice' || kind === 'december-solstice') {
      return {
        kind,
        text: longest ? `Longest day of the year${len}` : `Longest night of the year — the days get longer from here${len}`,
      }
    }
    return { kind, text: `${kind === 'march-equinox' ? (south ? 'Autumn' : 'Spring') : south ? 'Spring' : 'Autumn'} equinox — day and night are nearly equal${len}` }
  }
  return null
}

/** New Year's Eve evening through 2 AM on New Year's Day, local to the place */
export function newYearNote(w: WeatherData, now = Date.now()): { text: string; fireworks: boolean } | null {
  const p = localParts(now, w.timezone)
  if (p.m === 12 && p.d === 31 && p.h >= 18) {
    const left = (24 - p.h) * 60 - p.min
    const h = Math.floor(left / 60)
    const m = left % 60
    return { text: `New Year’s Eve · ${h > 0 ? `${h} h ${m} min` : `${m} min`} to midnight`, fireworks: p.h >= 20 }
  }
  if (p.m === 1 && p.d === 1 && p.h < 2) return { text: `Happy New Year! Welcome to ${p.y}`, fireworks: true }
  return null
}
