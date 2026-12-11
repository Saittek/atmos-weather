/**
 * Environment Canada forecast (GEM models: HRDPS 2.5 km → RDPS 10 km → GEM Global) via Open-Meteo's
 * /v1/gem endpoint, in Solara's WeatherData shape. GEM has no UV or visibility, so those come from
 * Open-Meteo's general forecast for the same spot and are merged in.
 */

const CURRENT =
  'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
const HOURLY =
  'temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,rain,showers,snowfall,weather_code,pressure_msl,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day'
const DAILY =
  'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,daylight_duration,sunshine_duration,precipitation_sum,rain_sum,showers_sum,snowfall_sum,precipitation_hours,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant'

/** Rough Canada test for callers that don't send a country (e.g. the widget). Errs toward Canada near the border, where GEM is still the better model. */
export function looksCanadian(lat, lon) {
  if (lon < -141 || lon > -52) return false
  if (lat >= 49) return true
  // Southern Ontario, Quebec and the Maritimes dip below the 49th parallel
  return lon >= -95 && lat >= 41.6
}

async function getJson(url) {
  const res = await fetch(url, { cf: { cacheTtl: 300, cacheEverything: true } })
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  return res.json()
}

/** Max of hourly precipitation chance for each forecast day (GEM has no daily value for it). */
function dailyPopFromHourly(hourly, dailyTimes) {
  const byDay = new Map()
  const t = hourly?.time ?? []
  const pop = hourly?.precipitation_probability ?? []
  for (let i = 0; i < t.length; i++) {
    const v = pop[i]
    if (v == null) continue
    const day = String(t[i]).slice(0, 10)
    byDay.set(day, Math.max(byDay.get(day) ?? 0, v))
  }
  return dailyTimes.map((d) => (byDay.has(d) ? byDay.get(d) : null))
}

function alignByTime(fromTimes, fromValues, toTimes) {
  const idx = new Map()
  ;(fromTimes ?? []).forEach((t, i) => idx.set(t, i))
  return toTimes.map((t) => {
    const i = idx.get(t)
    return i == null ? null : (fromValues?.[i] ?? null)
  })
}

export async function fetchEcccForecast(lat, lon, lite = false) {
  const days = '10' // GEM goes out about 10 days
  const gemParams = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: CURRENT,
    hourly: HOURLY,
    daily: DAILY,
    forecast_days: days,
    timezone: 'auto',
  })
  const extraParams = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: 'uv_index,visibility,precipitation_probability',
    daily: 'uv_index_max,precipitation_probability_max',
    minutely_15: 'precipitation,weather_code,temperature_2m,wind_speed_10m',
    forecast_minutely_15: '24',
    forecast_days: days,
    timezone: 'auto',
  })

  const [gem, extra] = await Promise.all([
    getJson(`https://api.open-meteo.com/v1/gem?${gemParams}`),
    getJson(`https://api.open-meteo.com/v1/forecast?${extraParams}`).catch(() => null),
  ])
  if (!gem?.current || !gem?.hourly?.time?.length || !gem?.daily?.time?.length) {
    throw new Error('Environment Canada forecast came back empty')
  }

  const hourly = { ...gem.hourly }
  const daily = { ...gem.daily }
  const hTimes = hourly.time
  const dTimes = daily.time

  if (extra?.hourly) {
    hourly.uv_index = alignByTime(extra.hourly.time, extra.hourly.uv_index, hTimes)
    hourly.visibility = alignByTime(extra.hourly.time, extra.hourly.visibility, hTimes)
    // Fill any gaps in GEM's precipitation chance from the general forecast
    const pop = alignByTime(extra.hourly.time, extra.hourly.precipitation_probability, hTimes)
    hourly.precipitation_probability = (hourly.precipitation_probability ?? []).map((v, i) => v ?? pop[i])
    if (!gem.hourly.precipitation_probability) hourly.precipitation_probability = pop
  }
  if (extra?.daily) {
    daily.uv_index_max = alignByTime(extra.daily.time, extra.daily.uv_index_max, dTimes)
  }
  const gemDailyPop = dailyPopFromHourly(hourly, dTimes)
  const extraDailyPop = extra?.daily
    ? alignByTime(extra.daily.time, extra.daily.precipitation_probability_max, dTimes)
    : []
  daily.precipitation_probability_max = gemDailyPop.map((v, i) => v ?? extraDailyPop[i] ?? null)

  const out = {
    ...gem,
    hourly,
    daily,
    solara_source: { strategy: 'environment canada', provider: 'eccc-gem' },
  }
  if (extra?.minutely_15) out.minutely_15 = extra.minutely_15
  void lite
  return out
}
