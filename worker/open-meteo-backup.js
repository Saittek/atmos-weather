/**
 * Open-Meteo forecast in Solara's WeatherData shape.
 * Used by /api/weather/google when Google Weather fails (daily quota used up, outage, no key),
 * so the app and the Home Screen widget keep getting a forecast.
 */

const CURRENT =
  'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
const HOURLY =
  'temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,rain,showers,snowfall,weather_code,pressure_msl,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day'
const DAILY =
  'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_sum,rain_sum,showers_sum,snowfall_sum,precipitation_hours,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant'

export async function fetchOpenMeteoBackup(lat, lon, lite = false) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: CURRENT,
    hourly: HOURLY,
    daily: DAILY,
    minutely_15: 'precipitation,weather_code,temperature_2m,wind_speed_10m',
    forecast_days: lite ? '10' : '14',
    forecast_minutely_15: '24',
    timezone: 'auto',
  })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    cf: { cacheTtl: 300, cacheEverything: true },
  })
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const data = await res.json()
  if (!data?.current || !data?.hourly?.time?.length) throw new Error('Open-Meteo returned no forecast')
  return { ...data, solara_source: { strategy: 'open-meteo backup', provider: 'open-meteo' } }
}
