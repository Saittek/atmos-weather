/**
 * On-device notifications for the extras (iPhone/Android app). Re-planned each time fresh weather
 * loads, so the text always matches the latest forecast.
 */
import type { LocationResult, WeatherData } from '../../api/types'
import { isNativeApp } from '../../lib/native'
import type { AuroraChance } from './aurora'
import type { Extras } from './extras'
import { whatToWear } from './extras'
import { SNOW_CODES, hoursAround } from './hours'
import { sunTimes } from '../special/sunPhase'

const ID_MORNING = 7101
const ID_PLUG = 7102
const ID_AURORA = 7103
const ID_GOLDEN = 7104
const AURORA_SENT_KEY = 'solara-aurora-sent-night'

export async function askNotificationPermission(): Promise<boolean> {
  if (!isNativeApp()) {
    if (typeof Notification === 'undefined') return false
    if (Notification.permission === 'granted') return true
    return (await Notification.requestPermission()) === 'granted'
  }
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const p = await LocalNotifications.requestPermissions()
    return p.display === 'granted'
  } catch {
    return false
  }
}

export async function planExtraNotifications(opts: {
  w: WeatherData
  loc: LocationResult
  extras: Extras
  fmt: (c: number) => string
  aurora: AuroraChance | null
}) {
  if (!isNativeApp()) return
  const { w, loc, extras, fmt, aurora } = opts
  let LN: typeof import('@capacitor/local-notifications').LocalNotifications
  try {
    LN = (await import('@capacitor/local-notifications')).LocalNotifications
    const perm = await LN.checkPermissions()
    if (perm.display !== 'granted') return
    await LN.cancel({ notifications: [{ id: ID_MORNING }, { id: ID_PLUG }, { id: ID_AURORA }, { id: ID_GOLDEN }] })
  } catch {
    return
  }
  const now = Date.now()
  const list: { id: number; title: string; body: string; schedule: { at: Date } }[] = []
  const hours = hoursAround(w, 40, 0, now)

  if (extras.morningNote) {
    const at = new Date(now)
    if (at.getHours() >= 7) at.setDate(at.getDate() + 1)
    at.setHours(7, 0, 0, 0)
    const h = hours.find((x) => Math.abs(x.ms - at.getTime()) < 45 * 60_000)
    const dayIdx = w.daily.time.findIndex((d) => d === at.toISOString().slice(0, 10) || new Date(`${d}T12:00`).toDateString() === at.toDateString())
    const hi = dayIdx >= 0 ? w.daily.temperature_2m_max[dayIdx] : null
    const dayPop = dayIdx >= 0 ? (w.daily.precipitation_probability_max?.[dayIdx] ?? 0) : 0
    const snowy = (dayIdx >= 0 ? (w.daily.snowfall_sum?.[dayIdx] ?? 0) > 0 : false) || (h ? SNOW_CODES.has(h.code) : false)
    if (h) {
      list.push({
        id: ID_MORNING,
        title: `${loc.name}: ${fmt(h.temp)} now${hi != null ? `, high ${fmt(hi)}` : ''}`,
        body: `Feels like ${fmt(h.feels)}. ${whatToWear(h.feels, h.wind, dayPop, snowy)}.`,
        schedule: { at },
      })
    }
  }

  if (extras.plugAlerts) {
    const at = new Date(now)
    at.setHours(20, 0, 0, 0)
    if (at.getTime() > now + 60_000) {
      const end = new Date(at)
      end.setDate(end.getDate() + 1)
      end.setHours(9, 0, 0, 0)
      const night = hours.filter((x) => x.ms >= at.getTime() && x.ms <= end.getTime())
      const low = night.length ? night.reduce((a, x) => (x.temp < a.temp ? x : a)) : null
      if (low && low.temp <= -15) {
        list.push({
          id: ID_PLUG,
          title: 'Plug in your vehicle tonight',
          body: `${loc.name} drops to ${fmt(low.temp)} around ${low.label}.`,
          schedule: { at },
        })
      }
    }
  }

  if (extras.auroraAlerts && aurora && (aurora.level === 'good' || aurora.level === 'great') && aurora.bestMs) {
    // This runs on every forecast load. When the best time is already close, the alert would go out
    // a minute later every time the app opens, so only send that "right now" alert once a night.
    const soon = aurora.bestMs - 30 * 60_000 <= now + 60_000
    const night = new Date(aurora.bestMs - 12 * 3600_000).toDateString()
    let sent = false
    try {
      sent = localStorage.getItem(AURORA_SENT_KEY) === night
    } catch {
      /* ignore */
    }
    if (!soon) {
      list.push({ id: ID_AURORA, title: aurora.title, body: aurora.detail, schedule: { at: new Date(aurora.bestMs - 30 * 60_000) } })
    } else if (!sent) {
      try {
        localStorage.setItem(AURORA_SENT_KEY, night)
      } catch {
        /* ignore */
      }
      list.push({ id: ID_AURORA, title: aurora.title, body: aurora.detail, schedule: { at: new Date(now + 60_000) } })
    }
  }

  if (extras.goldenHour) {
    const s = sunTimes(w, now)
    // Today's golden hour, or tomorrow's once today's has passed
    const sets = [s?.set, s ? s.set + 86400_000 : undefined].filter((x): x is number => x != null)
    for (const set of sets) {
      const start = set - 60 * 60_000
      const at = start - 20 * 60_000
      if (at <= now + 60_000) continue
      const h = hours.find((x) => Math.abs(x.ms - set) <= 45 * 60_000)
      if (h && h.cloud <= 60 && h.pop < 40) {
        const sky = h.cloud <= 20 ? 'Clear skies' : 'Mostly clear skies'
        list.push({
          id: ID_GOLDEN,
          title: 'Golden hour in 20 minutes',
          body: `${sky} in ${loc.name} · sunset at ${new Date(set).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`,
          schedule: { at: new Date(at) },
        })
      }
      break
    }
  }

  if (list.length) {
    try {
      await LN.schedule({ notifications: list })
    } catch {
      /* ignore */
    }
  }
}
