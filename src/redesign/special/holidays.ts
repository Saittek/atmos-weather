/**
 * Light holiday touches for the sky and the horizon: New Year's, Valentine's Day, Easter, Canada Day,
 * the Fourth of July, Halloween and Christmas. Dates are read in the place's own time zone, and each
 * touch only shows on or right around the day itself (Christmas lights stay up all December).
 */
import type { WeatherData } from '../../api/types'
import { localParts } from './sunPhase'

export type HolidayId = 'newyear' | 'valentine' | 'easter' | 'canada' | 'july4' | 'halloween' | 'christmas'
export type Rgb = readonly [number, number, number]

export interface Holiday {
  id: HolidayId
  /** The chip under the temperature, only on the day itself */
  chip: { icon: string; text: string } | null
  /** Fireworks going off behind the horizon right now, in these colours */
  fireworks: Rgb[] | null
  /** Christmas Eve and Christmas Day: extra lights on the horizon */
  big?: boolean
  /** Christmas Eve night: a sleigh crosses the sky now and then */
  sleigh?: boolean
}

export const PARTY: Rgb[] = [
  [255, 212, 92],
  [255, 92, 170],
  [92, 192, 255],
  [124, 255, 156],
  [200, 124, 255],
  [255, 142, 72],
]
const WHITE: Rgb = [255, 255, 255]
const RED: Rgb = [255, 58, 58]
const BLUE: Rgb = [84, 134, 255]
const CANADA: Rgb[] = [RED, WHITE, RED, [255, 110, 110]]
const USA: Rgb[] = [RED, WHITE, BLUE, [255, 110, 110], [140, 176, 255]]

/** Easter Sunday (Gregorian calendar), anonymous algorithm */
export function easterSunday(y: number): { m: number; d: number } {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return { m: Math.floor(n / 31), d: (n % 31) + 1 }
}

const CA_TZ =
  /^America\/(Toronto|Montreal|Vancouver|Edmonton|Calgary|Winnipeg|Regina|Swift_Current|Halifax|St_Johns|Moncton|Glace_Bay|Goose_Bay|Whitehorse|Dawson|Dawson_Creek|Fort_Nelson|Creston|Yellowknife|Inuvik|Iqaluit|Rankin_Inlet|Resolute|Cambridge_Bay|Thunder_Bay|Nipigon|Rainy_River|Atikokan|Blanc-Sablon|Pangnirtung)$/
const US_TZ =
  /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Juneau|Sitka|Yakutat|Nome|Metlakatla|Adak|Boise|Detroit|Menominee|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/Honolulu)$/

function countryOf(code: string | undefined, timeZone: string | undefined): string | null {
  if (code) return code.toUpperCase()
  if (timeZone && CA_TZ.test(timeZone)) return 'CA'
  if (timeZone && US_TZ.test(timeZone)) return 'US'
  return null
}

const dayNum = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86_400_000

/**
 * The holiday touch for a place right now, if any. `dark` is whether the sky is at dusk or night,
 * which is when the Canada Day and Fourth of July fireworks go up.
 */
export function holidayAt(w: WeatherData, now: number, countryCode: string | undefined, dark: boolean): Holiday | null {
  const p = localParts(now, w.timezone)
  const { y, m, d, h } = p

  // New Year's: the countdown all of New Year's Eve, fireworks from 6 PM through the whole of New Year's Day
  if (m === 12 && d === 31) {
    const left = (24 - h) * 60 - p.min
    const text = h >= 18 ? `New Year’s Eve · ${left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min` : `${left} min`} to midnight` : 'New Year’s Eve'
    return { id: 'newyear', chip: { icon: '🎆', text }, fireworks: h >= 18 ? PARTY : null }
  }
  if (m === 1 && d === 1) return { id: 'newyear', chip: { icon: '🎆', text: `Happy New Year! Welcome to ${y}` }, fireworks: PARTY }

  if (m === 2 && d === 14) return { id: 'valentine', chip: { icon: '💗', text: 'Happy Valentine’s Day' }, fireworks: null }

  // Easter weekend: Saturday through Monday
  const e = easterSunday(y)
  const fromEaster = dayNum(y, m, d) - dayNum(y, e.m, e.d)
  if (fromEaster >= -1 && fromEaster <= 1) return { id: 'easter', chip: fromEaster === 0 ? { icon: '🌷', text: 'Happy Easter' } : null, fireworks: null }

  const country = countryOf(countryCode, w.timezone)
  // Canada Day and the Fourth of July: a flag by day, fireworks once it's dark (and until 1 AM)
  if (country === 'CA' && ((m === 7 && d === 1) || (m === 7 && d === 2 && h < 1))) {
    return { id: 'canada', chip: d === 1 ? { icon: '🍁', text: 'Happy Canada Day' } : null, fireworks: dark && (d === 2 || h >= 18) ? CANADA : null }
  }
  if (country === 'US' && ((m === 7 && d === 4) || (m === 7 && d === 5 && h < 1))) {
    return { id: 'july4', chip: d === 4 ? { icon: '🎇', text: 'Happy Fourth of July' } : null, fireworks: dark && (d === 5 || h >= 18) ? USA : null }
  }

  if (m === 10 && (d === 30 || d === 31)) return { id: 'halloween', chip: d === 31 ? { icon: '🎃', text: 'Happy Halloween' } : null, fireworks: null }

  // Christmas lights stay up all of December (New Year's Eve takes over on the 31st), with extra
  // lights on Christmas Eve and Christmas Day and a sleigh crossing the sky on Christmas Eve night
  if (m === 12 && d <= 30) {
    const chip = d === 24 ? { icon: '🎄', text: 'Christmas Eve' } : d === 25 ? { icon: '🎄', text: 'Merry Christmas' } : null
    const sleigh = dark && ((d === 24 && h >= 16) || (d === 25 && h < 5))
    return { id: 'christmas', chip, fireworks: null, big: d === 24 || d === 25, sleigh }
  }
  return null
}
