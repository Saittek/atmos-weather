import type { WeatherData } from '../../api/types'
import { FREEZING_CODES, SNOW_CODES, WET_CODES, hoursAround, partOfDay, type Hour } from './hours'

export type InsightTone = 'danger' | 'warn' | 'info'

export interface Insight {
  id: string
  icon: 'frost' | 'plug' | 'windshield' | 'ice' | 'blowing' | 'aurora' | 'models' | 'time'
  tone: InsightTone
  title: string
  detail: string
}

/** Format a °C value for the user's units */
export type TempFmt = (c: number) => string
/** Format a km/h value for the user's units */
export type SpeedFmt = (kmh: number) => string
const kmh: SpeedFmt = (v) => `${Math.round(v)} km/h`

/** Environment Canada wind chill (°C, wind km/h) */
export function windChill(tempC: number, windKmh: number): number {
  if (tempC > 10 || windKmh < 5) return tempC
  const v = Math.pow(windKmh, 0.16)
  return 13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v
}

/** Environment Canada frostbite guide: minutes until exposed skin can freeze, or null if low risk */
export function frostbiteMinutes(chill: number): { label: string; minutes: number } | null {
  if (chill > -28) return null
  if (chill > -40) return { label: '10 to 30 minutes', minutes: 10 }
  if (chill > -48) return { label: '5 to 10 minutes', minutes: 5 }
  if (chill > -55) return { label: '2 to 5 minutes', minutes: 2 }
  return { label: 'under 2 minutes', minutes: 1 }
}

function frostbite(now: Hour | undefined, next: Hour[]): Insight | null {
  if (!now) return null
  const chillNow = Math.round(windChill(now.temp, now.wind))
  const fb = frostbiteMinutes(chillNow)
  if (fb) {
    return {
      id: 'frostbite',
      icon: 'frost',
      tone: fb.minutes <= 5 ? 'danger' : 'warn',
      title: `Exposed skin can freeze in ${fb.label}`,
      detail: `Wind chill ${chillNow}. Cover your face, ears and hands.`,
    }
  }
  // Coming later today?
  const worst = next.reduce<{ h: Hour; c: number } | null>((acc, h) => {
    const c = windChill(h.temp, h.wind)
    return !acc || c < acc.c ? { h, c } : acc
  }, null)
  if (worst) {
    const fbLater = frostbiteMinutes(worst.c)
    if (fbLater) {
      return {
        id: 'frostbite',
        icon: 'frost',
        tone: 'warn',
        title: `Frostbite risk ${partOfDay(worst.h.ms)}`,
        detail: `Wind chill near ${Math.round(worst.c)} around ${worst.h.label}: exposed skin can freeze in ${fbLater.label}.`,
      }
    }
  }
  return null
}

/** Plug in the block heater when the overnight low reaches about -15 °C */
function plugIn(hours: Hour[], fmt: TempFmt, now = Date.now()): Insight | null {
  const d = new Date(now)
  if (d.getHours() < 12) return null
  // From 6 PM tonight to 9 AM tomorrow
  const start = new Date(d)
  start.setHours(18, 0, 0, 0)
  const end = new Date(d)
  end.setDate(end.getDate() + 1)
  end.setHours(9, 0, 0, 0)
  const night = hours.filter((h) => h.ms >= Math.min(start.getTime(), now) && h.ms <= end.getTime())
  if (!night.length) return null
  const low = night.reduce((a, h) => (h.temp < a.temp ? h : a))
  if (low.temp > -15) return null
  return {
    id: 'plug',
    icon: 'plug',
    tone: low.temp <= -25 ? 'warn' : 'info',
    title: 'Plug in your vehicle tonight',
    detail: `Low of ${fmt(low.temp)} around ${low.label}. Set the block heater on a timer for 3 to 4 hours before you leave.`,
  }
}

/** Frost on windshields: clear, calm, near-saturated early morning at or below freezing */
function windshieldFrost(hours: Hour[], now = Date.now()): Insight | null {
  const d = new Date(now)
  const target = new Date(d)
  if (d.getHours() >= 9) target.setDate(target.getDate() + 1)
  const morning = hours.filter((h) => {
    const hh = new Date(h.ms)
    return hh.toDateString() === target.toDateString() && hh.getHours() >= 4 && hh.getHours() <= 8
  })
  const hit = morning.find(
    (h) =>
      h.temp <= 1 &&
      h.temp >= -18 &&
      h.dew != null &&
      h.temp - h.dew <= 2.5 &&
      h.cloud <= 40 &&
      h.wind <= 12 &&
      h.precip < 0.1,
  )
  if (!hit) return null
  return {
    id: 'windshield',
    icon: 'windshield',
    tone: 'info',
    title: `Frosty windshields ${partOfDay(hit.ms)}`,
    detail: `Clear and calm by ${hit.label}: give yourself 5 extra minutes to scrape.`,
  }
}

/** Black ice: freezing rain/drizzle, or wet roads followed by a refreeze */
function blackIce(hours: Hour[]): Insight | null {
  const fz = hours.find((h) => FREEZING_CODES.has(h.code) && h.pop >= 30)
  if (fz) {
    return {
      id: 'ice',
      icon: 'ice',
      tone: 'danger',
      title: `Freezing rain ${partOfDay(fz.ms)}`,
      detail: `Expect black ice from ${fz.label}. Roads, steps and sidewalks can turn glassy fast.`,
    }
  }
  for (let k = 0; k < hours.length; k++) {
    const h = hours[k]
    const wetOrMelt = (WET_CODES.has(h.code) && h.precip >= 0.1) || (h.temp >= 1 && h.precip >= 0.1)
    if (!wetOrMelt) continue
    const refreeze = hours.slice(k + 1, k + 8).find((x) => x.temp <= -1)
    if (refreeze) {
      return {
        id: 'ice',
        icon: 'ice',
        tone: 'warn',
        title: `Black ice risk ${partOfDay(refreeze.ms)}`,
        detail: `Wet roads from ${h.label} freeze as it drops below zero around ${refreeze.label}. Watch bridges and shaded spots.`,
      }
    }
  }
  return null
}

/** Blowing snow / whiteouts: strong wind on cold, snowy ground */
function blowingSnow(past: Hour[], hours: Hour[], spd: SpeedFmt): Insight | null {
  const recentSnow = [...past, ...hours.slice(0, 6)].reduce((a, h) => a + h.snow, 0)
  const hit = hours.find(
    (h) =>
      h.temp <= -2 &&
      (h.wind >= 30 || h.gust >= 45) &&
      (recentSnow >= 1 || SNOW_CODES.has(h.code)),
  )
  if (!hit) return null
  const whiteout =
    (hit.gust >= 60 && (SNOW_CODES.has(hit.code) || hit.snow >= 0.3)) || (hit.vis != null && hit.vis < 400)
  return {
    id: 'blowing',
    icon: 'blowing',
    tone: whiteout ? 'danger' : 'warn',
    title: whiteout ? `Whiteout risk ${partOfDay(hit.ms)}` : `Blowing snow ${partOfDay(hit.ms)}`,
    detail: `Gusts to ${spd(hit.gust)} from ${hit.label}. ${
      whiteout ? 'Visibility on open highways can drop to near zero. Consider waiting it out.' : 'Visibility will drop on open roads and highways.'
    }`,
  }
}

/** Winter cards for the next ~24 h, most urgent first */
export function winterInsights(w: WeatherData, fmt: TempFmt, now = Date.now(), spd: SpeedFmt = kmh): Insight[] {
  const hours = hoursAround(w, 30, 0, now)
  if (!hours.length) return []
  const past = hoursAround(w, 0, 24, now).filter((h) => h.ms < now)
  const cur = hours[0]
  const next18 = hours.slice(1, 19)
  const list = [
    frostbite(cur, next18),
    blackIce(hours.slice(0, 24)),
    blowingSnow(past, hours.slice(0, 24), spd),
    plugIn(hours, fmt, now),
    windshieldFrost(hours, now),
  ].filter((x): x is Insight => Boolean(x))
  const rank: Record<InsightTone, number> = { danger: 0, warn: 1, info: 2 }
  return list.sort((a, b) => rank[a.tone] - rank[b.tone])
}
