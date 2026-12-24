/**
 * Lock Screen / Dynamic Island countdown when rain or snow is about to start (iPhone, iOS 16.1+).
 * The native side lives in the SolaraWidget plugin and widget extension.
 */
import { registerPlugin } from '@capacitor/core'
import type { LocationResult, WeatherData } from '../../api/types'
import { isIOS, isNativeApp } from '../../lib/native'
import type { Units } from '../../utils/format'
import { parseWeatherLocal } from '../../utils/format'
import { SNOW_CODES, FREEZING_CODES, hoursAround } from './hours'

interface PrecipActivityPlugin {
  startPrecipActivity(opts: {
    kind: 'snow' | 'rain' | 'mix'
    place: string
    startsAt: number
    endsAt: number
    headline: string
    detail: string
  }): Promise<{ ok: boolean; reason?: string }>
  endPrecipActivity(): Promise<void>
}

type PrecipActivity = Parameters<PrecipActivityPlugin['startPrecipActivity']>[0]

const Native = registerPlugin<PrecipActivityPlugin>('SolaraWidget')
/**
 * What the Lock Screen shows: '' for nothing, null when we don't know. A countdown outlives the app,
 * so a fresh launch may find one that is still up for the last place.
 */
let shown: string | null = null
let wanted: { key: string; opts: PrecipActivity } | null = null
let queue: Promise<void> = Promise.resolve()

/** Native calls run one at a time, and only the newest request counts, so a slow call for the last place can't win */
function show(next: { key: string; opts: PrecipActivity } | null): Promise<void> {
  wanted = next
  queue = queue.then(async () => {
    const target = wanted
    const key = target?.key ?? ''
    if (key === shown) return
    try {
      if (!target) await Native.endPrecipActivity()
      else if (!(await Native.startPrecipActivity(target.opts)).ok) return
      shown = key
    } catch {
      /* older app build without the native part, or Live Activities turned off */
    }
  })
  return queue
}

/** Take the countdown down (the setting was turned off) */
export async function endPrecipActivity() {
  if (!isNativeApp() || !isIOS()) return
  await show(null)
}

/** Start, update or end the countdown from the latest forecast */
export async function syncPrecipActivity(w: WeatherData, loc: LocationResult, units: Units) {
  if (!isNativeApp() || !isIOS()) return
  const now = Date.now()
  const hours = hoursAround(w, 4, 0, now)
  const m15 = w.minutely_15
  let startMs: number | null = null
  let endMs: number | null = null
  let kind: 'snow' | 'rain' | 'mix' = 'rain'
  // Prefer the 15-minute data for the next ~2 hours
  if (m15?.time?.length && m15.precipitation?.length) {
    for (let i = 0; i < m15.time.length; i++) {
      const t = parseWeatherLocal(m15.time[i], w.timezone)
      if (!Number.isFinite(t) || t < now - 15 * 60_000) continue
      const wet = (m15.precipitation[i] ?? 0) >= 0.1
      if (wet && startMs == null) startMs = t
      if (!wet && startMs != null) {
        endMs = t
        break
      }
    }
  }
  if (startMs == null) {
    const first = hours.find((h) => h.pop >= 60 && h.precip >= 0.1)
    if (first) {
      startMs = first.ms
      const after = hours.find((h) => h.ms > first.ms && (h.pop < 40 || h.precip < 0.05))
      endMs = after?.ms ?? first.ms + 3 * 3600_000
    }
  }
  const at = hours.find((h) => startMs != null && Math.abs(h.ms - startMs) <= 3600_000) ?? hours[0]
  if (at) kind = FREEZING_CODES.has(at.code) ? 'mix' : SNOW_CODES.has(at.code) || at.snow > 0 || at.temp <= 0.5 ? 'snow' : 'rain'

  // Only show when it starts within 90 minutes and hasn't been going for long
  const soon = startMs != null && startMs - now <= 90 * 60_000 && (endMs ?? Infinity) > now
  if (!soon) return show(null)
  const word = kind === 'snow' ? 'Snow' : kind === 'mix' ? 'Freezing rain' : 'Rain'
  const started = startMs! <= now
  const tempTxt = at ? `${Math.round(units === 'imperial' ? (at.temp * 9) / 5 + 32 : at.temp)}°` : ''
  await show({
    // Not the temperature: a one-degree change shouldn't bring back a countdown that was swiped away
    key: `${loc.name}|${loc.latitude.toFixed(2)},${loc.longitude.toFixed(2)}|${kind}|${Math.round(startMs! / 300_000)}|${Math.round((endMs ?? 0) / 300_000)}`,
    opts: {
      kind,
      place: loc.name,
      startsAt: startMs!,
      endsAt: endMs ?? startMs! + 2 * 3600_000,
      headline: started ? `${word} in ${loc.name}` : `${word} soon in ${loc.name}`,
      detail: `${tempTxt}${endMs ? ` · until about ${new Date(endMs).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}`,
    },
  })
}
