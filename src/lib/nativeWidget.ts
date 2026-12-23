/**
 * Native iOS Home Screen widget (WidgetKit) bridge.
 * Uses @solara/widget Capacitor plugin → App Group shared store.
 */
import { SolaraWidget } from '@solara/widget'
import type { LocationResult, WeatherAlert, WeatherData } from '../api/types'
import { readExtras } from '../redesign/insights/extras'
import { isSevereWarning } from '../redesign/scene'
import type { Units } from '../utils/format'
import { getWeatherInfo } from '../utils/weatherCodes'
import { todayDailyIndex, nextPrecipLabel } from '../utils/weatherStory'
import { willIGetWet } from '../utils/wetSummary'
import { precipKindAhead, precipTimingShort } from '../utils/precipTiming'
import { buildStargazeBrief, gradeLabel } from '../utils/stargaze'
import { isIOS, isNativeApp } from './native'
import { formatHour, formatWeekday, parseWeatherLocal } from '../utils/format'

export interface WidgetSnapshotPayload {
  placeName: string
  lat: number
  lon: number
  tempC: number
  feelsLikeC?: number
  highC?: number
  lowC?: number
  code: number
  condition: string
  pop?: number
  updatedAt: number
  units: 'metric' | 'imperial'
  deepLink?: string
  /** Day-relevant extras for medium/large Home Screen widget */
  humidity?: number
  windKmh?: number
  windDeg?: number
  windGustKmh?: number
  uvMax?: number
  sunrise?: string
  sunset?: string
  precipMm?: number
  dayHint?: string
  /** Tonight stargaze score 0–100 when available */
  stargazeScore?: number
  stargazeLabel?: string
  /** 1 when it's daytime at the place right now (picks the sky colours) */
  isDay?: number
  /** Next ~12 hours; the widget drops hours that have passed */
  hours?: WidgetHour[]
  /** Today plus the next few days */
  days?: WidgetDay[]
  /** 1 when a severe storm / tornado / hurricane warning is active (severe storm sky) */
  severe?: number
  /** Colour the big temperature hot-to-cold (the app's "Colour the temperature" setting) */
  tempColour?: boolean
}

export interface WidgetHour {
  /** Epoch seconds at the start of the hour */
  t: number
  /** Short label in the place's time, e.g. "7pm" */
  l: string
  code: number
  tempC: number
  pop?: number
  isDay?: number
}

export interface WidgetDay {
  /** "Today", "Fri", … */
  l: string
  code: number
  hiC: number
  loC: number
  pop?: number
}

function num(v: unknown): number | undefined {
  const n = Number(v)
  return v != null && Number.isFinite(n) ? n : undefined
}

function roundOpt(n: number | undefined): number | undefined {
  return n == null ? undefined : Math.round(n)
}

function buildWidgetHours(weather: WeatherData, count = 12): WidgetHour[] {
  const h = weather.hourly
  if (!h?.time?.length) return []
  const now = Date.now()
  const s = h.time.findIndex((iso) => parseWeatherLocal(iso, weather.timezone) > now - 3600_000)
  if (s < 0) return []
  const out: WidgetHour[] = []
  for (let i = s; i < h.time.length && out.length < count; i++) {
    const temp = num(h.temperature_2m?.[i])
    const code = num(h.weather_code?.[i])
    if (temp == null || code == null) continue
    out.push({
      t: Math.round(parseWeatherLocal(h.time[i], weather.timezone) / 1000),
      l: formatHour(h.time[i], weather.timezone).replace(/\s/g, '').toLowerCase(),
      code: Math.round(code),
      tempC: temp,
      pop: roundOpt(num(h.precipitation_probability?.[i])),
      isDay: h.is_day?.[i] === 0 ? 0 : 1,
    })
  }
  return out
}

function buildWidgetDays(weather: WeatherData, start: number, count = 6): WidgetDay[] {
  const d = weather.daily
  if (!d?.time?.length) return []
  const out: WidgetDay[] = []
  for (let i = start; i < d.time.length && out.length < count; i++) {
    const hi = num(d.temperature_2m_max?.[i])
    const lo = num(d.temperature_2m_min?.[i])
    const code = num(d.weather_code?.[i])
    if (hi == null || lo == null || code == null) continue
    out.push({
      l: i === start ? 'Today' : formatWeekday(d.time[i], weather.timezone),
      code: Math.round(code),
      hiC: hi,
      loC: lo,
      pop: roundOpt(num(d.precipitation_probability_max?.[i])),
    })
  }
  return out
}

function buildDayHint(opts: {
  code: number
  pop?: number
  uvMax?: number
  windKmh?: number
  precipMm?: number
  highC?: number
  nextPrecip?: string | null
  precipShort?: string | null
  wetTitle?: string | null
  stargazeScore?: number
  stargazeLabel?: string
  kind?: 'snow' | 'mix' | 'rain'
}): string | undefined {
  const {
    code,
    pop,
    uvMax,
    windKmh,
    precipMm,
    highC,
    nextPrecip,
    precipShort,
    wetTitle,
    stargazeScore,
    stargazeLabel,
  } = opts
  const kind = opts.kind ?? 'rain'
  // Daytime: lead with precip timing. Night: allow stargaze when strong.
  const hour = new Date().getHours()
  const nightish = hour >= 19 || hour < 6
  if (nightish && stargazeScore != null && stargazeScore >= 62 && stargazeLabel) {
    return `✨ Tonight ${stargazeScore} · ${stargazeLabel} for stars`
  }
  const precipLine = precipShort || nextPrecip
  if (precipLine && /rain|snow|flurr|shower|precip|wet|umbrella|wintry|starts|falling/i.test(precipLine)) {
    return precipLine.length > 48 ? `${precipLine.slice(0, 45)}…` : precipLine
  }
  if (wetTitle && /wet|umbrella|rain|snow/i.test(wetTitle) && !/dry/i.test(wetTitle)) {
    return wetTitle.length > 48 ? `${wetTitle.slice(0, 45)}…` : wetTitle
  }
  if (!nightish && stargazeScore != null && stargazeScore >= 72 && stargazeLabel) {
    return `✨ Tonight ${stargazeScore} · ${stargazeLabel}`
  }
  if (code >= 95) return 'Thunderstorm risk today'
  if (code >= 71 && code <= 77) return 'Snow in the forecast'
  if (pop != null && pop >= 60) {
    if (kind === 'snow') return `Snow likely · ${pop}% chance`
    if (kind === 'mix') return `Wintry mix likely · ${pop}% chance`
    return `Rain likely · ${pop}% chance`
  }
  if (pop != null && pop >= 40) {
    if (kind === 'snow') return 'Flurries possible today'
    if (kind === 'mix') return 'Wintry mix possible today'
    return 'Showers possible today'
  }
  if (precipMm != null && precipMm >= 5 && kind === 'rain') return `Wet day · ~${Math.round(precipMm)} mm`
  if (uvMax != null && uvMax >= 8) return 'Very high UV — cover up'
  if (uvMax != null && uvMax >= 6) return 'High UV this afternoon'
  if (windKmh != null && windKmh >= 45) return 'Windy — gusty conditions'
  if (windKmh != null && windKmh >= 30) return 'Breezy day'
  if (highC != null && highC >= 30) return 'Hot day — stay hydrated'
  if (highC != null && highC <= -15) return 'Bitter cold — dress in layers'
  if (code === 0 || code === 1) return 'Nice day overall'
  if (code === 45 || code === 48) return 'Foggy — watch visibility'
  return undefined
}

/** Build snapshot from forecast + place (temps stored as °C; widget converts for imperial). */
export function buildWidgetSnapshot(
  location: LocationResult,
  weather: WeatherData,
  units: Units,
): WidgetSnapshotPayload {
  const ti = Math.max(0, todayDailyIndex(weather))
  const code = weather.current?.weather_code ?? 0
  const info = getWeatherInfo(code, true)
  const pop =
    weather.daily?.precipitation_probability_max?.[ti] ??
    weather.hourly?.precipitation_probability?.[0] ??
    undefined

  const high = weather.daily?.temperature_2m_max?.[ti]
  const low = weather.daily?.temperature_2m_min?.[ti]
  const humidity = weather.current?.relative_humidity_2m
  const windKmh = weather.current?.wind_speed_10m
  const windDeg = weather.current?.wind_direction_10m
  const windGustKmh = weather.current?.wind_gusts_10m
  const uvMax = weather.daily?.uv_index_max?.[ti]
  const sunrise = weather.daily?.sunrise?.[ti]
  const sunset = weather.daily?.sunset?.[ti]
  const precipMm = weather.daily?.precipitation_sum?.[ti]

  const tempNow = Number(weather.current?.temperature_2m ?? 0)
  const highN =
    high != null && Number.isFinite(high) ? Math.max(Number(high), tempNow) : tempNow
  const lowN =
    low != null && Number.isFinite(low) ? Math.min(Number(low), tempNow) : tempNow
  const popN = pop != null && Number.isFinite(pop) ? Math.round(Number(pop)) : undefined
  const uvN = uvMax != null && Number.isFinite(uvMax) ? Number(uvMax) : undefined
  const windN = windKmh != null && Number.isFinite(windKmh) ? Number(windKmh) : undefined
  const precipN = precipMm != null && Number.isFinite(precipMm) ? Number(precipMm) : undefined
  const nextPrecip = nextPrecipLabel(weather)
  let precipShort: string | null = null
  try {
    precipShort = precipTimingShort(weather, units)
  } catch {
    precipShort = null
  }
  const wet = willIGetWet(weather)
  let stargazeScore: number | undefined
  let stargazeLabel: string | undefined
  try {
    const sg = buildStargazeBrief(weather, {
      lat: location.latitude,
      lon: location.longitude,
    })
    stargazeScore = sg.imagingScore
    stargazeLabel = gradeLabel(sg.imagingGrade)
  } catch {
    /* optional */
  }

  return {
    placeName: (location.name || 'Home').replace(/\s*\(Home\)\s*$/i, '').trim() || 'Home',
    lat: Number(location.latitude),
    lon: Number(location.longitude),
    tempC: tempNow,
    feelsLikeC:
      weather.current?.apparent_temperature != null
        ? Number(weather.current.apparent_temperature)
        : undefined,
    highC: highN,
    lowC: lowN,
    code: Number(code),
    condition: info.label || info.description || 'Weather',
    pop: popN,
    updatedAt: Date.now() / 1000,
    units: units === 'imperial' ? 'imperial' : 'metric',
    deepLink: 'solara://home',
    humidity:
      humidity != null && Number.isFinite(humidity) ? Math.round(Number(humidity)) : undefined,
    windKmh: windN,
    windDeg: windDeg != null && Number.isFinite(windDeg) ? Math.round(Number(windDeg)) : undefined,
    windGustKmh:
      windGustKmh != null && Number.isFinite(windGustKmh) ? Number(windGustKmh) : undefined,
    uvMax: uvN,
    sunrise: typeof sunrise === 'string' && sunrise ? sunrise : undefined,
    sunset: typeof sunset === 'string' && sunset ? sunset : undefined,
    precipMm: precipN,
    dayHint: buildDayHint({
      code: Number(code),
      pop: popN,
      uvMax: uvN,
      windKmh: windN,
      precipMm: precipN,
      highC: highN,
      nextPrecip,
      precipShort,
      wetTitle: wet.title,
      stargazeScore,
      stargazeLabel,
      kind: precipKindAhead(weather, 24),
    }),
    stargazeScore,
    stargazeLabel,
    isDay: weather.current?.is_day === 0 ? 0 : 1,
    hours: buildWidgetHours(weather),
    days: buildWidgetDays(weather, ti),
    tempColour: readExtras().tempColour,
  }
}

export function isNativeIosWidgetSupported(): boolean {
  return isNativeApp() && isIOS()
}

/**
 * Publish weather for the Home Screen tile.
 * Prefers exact home pin when the loaded place is home (or only home weather was passed).
 */
export async function publishNativeWidgetSnapshot(opts: {
  location: LocationResult
  weather: WeatherData
  units: Units
  homeLocation?: LocationResult | null
  /** Active alerts, when loaded: a severe storm warning switches the widget to the severe sky */
  alerts?: WeatherAlert[]
}): Promise<void> {
  if (!isNativeIosWidgetSupported()) return
  if (!opts.weather?.current || !opts.location) return

  try {
    // Tile should show home when user has a home pin and we're viewing home
    // (or when caller passes home as location). Never invent coords without weather.
    let place = opts.location
    const home = opts.homeLocation
    if (home && Number.isFinite(home.latitude) && Number.isFinite(home.longitude)) {
      const sameHome =
        Math.abs(home.latitude - opts.location.latitude) < 0.0008 &&
        Math.abs(home.longitude - opts.location.longitude) < 0.0008
      if (sameHome) {
        place = {
          ...opts.location,
          name:
            (home.name || opts.location.name || 'Home').replace(/\s*\(Home\)\s*$/i, '').trim() ||
            'Home',
          latitude: home.latitude,
          longitude: home.longitude,
        }
      }
    }

    const snapshot = buildWidgetSnapshot(place, opts.weather, opts.units)
    if (opts.alerts?.some(isSevereWarning)) snapshot.severe = 1
    if (!Number.isFinite(snapshot.lat) || !Number.isFinite(snapshot.lon)) return

    const result = await SolaraWidget.setSnapshot({ json: JSON.stringify(snapshot) })
    console.info('[SolaraWidget] snapshot written', result)
    try {
      await SolaraWidget.reload()
    } catch {
      /* ignore */
    }
  } catch (err) {
    console.warn('[SolaraWidget] publish failed', err)
  }
}

export async function reloadNativeWidgets(): Promise<void> {
  if (!isNativeIosWidgetSupported()) return
  try {
    await SolaraWidget.reload()
  } catch {
    /* ignore */
  }
}
