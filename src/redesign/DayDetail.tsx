import { useState } from 'react'
import type { WeatherData } from '../api/types'
import {
  convertTemp,
  formatHour,
  formatPrecip,
  formatSnowAmount,
  formatSpeed,
  formatTime,
  type Units,
} from '../utils/format'
import { FilledIcon, PopIcon } from './FilledIcon'
import { judgeDay, type ModelDay } from './insights/confidence'
import { shortLabel } from './scene'

const t = (c: number, u: Units) => Math.round(convertTemp(c, u))
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const compass = (deg: number) => COMPASS[Math.round(((deg % 360) + 360) / 45) % 8]

/** Most common hourly code in a set of hours; ties go to the more severe code. */
function modeCode(codes: number[], fallback: number) {
  const m = new Map<number, number>()
  codes.forEach((c) => m.set(c, (m.get(c) ?? 0) + 1))
  let best = fallback
  let n = 0
  for (const [c, k] of m) if (k > n || (k === n && c > best)) [best, n] = [c, k]
  return best
}

/** Snow with its unit (cm / in) */
const snowStr = (cm: number, u: Units) => `${formatSnowAmount(cm, u)} ${u === 'metric' ? 'cm' : 'in'}`

const uvWord = (uv: number) => (uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme')

/** A plain-English rundown of the day, built from the forecast numbers. */
function daySummary(w: WeatherData, i: number, units: Units, dayLabel: string, nightLabel: string): string {
  const d = w.daily
  const parts: string[] = []
  const snow = d.snowfall_sum?.[i] ?? 0
  const rain = (d.rain_sum?.[i] ?? 0) + (d.showers_sum?.[i] ?? 0)
  const pop = Math.round(d.precipitation_probability_max?.[i] ?? 0)
  const gust = d.wind_gusts_10m_max?.[i] ?? 0
  const hi = d.temperature_2m_max[i]

  parts.push(dayLabel === nightLabel ? `${dayLabel} all day and night.` : `${dayLabel} during the day, ${nightLabel.toLowerCase()} overnight.`)
  if (snow >= 0.5) parts.push(`Snow adding up to about ${snowStr(snow, units)}.`)
  if (rain >= 0.5) parts.push(`Around ${formatPrecip(rain, units)} of rain${hi <= 1 ? ', possibly freezing' : ''}.`)
  if (snow < 0.5 && rain < 0.5) parts.push(pop >= 30 ? `A ${pop}% chance of a few flakes or drops.` : 'Little to no precipitation expected.')
  if (gust >= 60) parts.push(`Strong gusts up to ${formatSpeed(gust, units)}.`)
  else if (gust >= 40) parts.push(`Breezy, gusts to ${formatSpeed(gust, units)}.`)
  const feelsMin = d.apparent_temperature_min?.[i]
  if (feelsMin != null && feelsMin <= -20) parts.push(`Feels as cold as ${t(feelsMin, units)}° with the wind — dress for frostbite risk.`)
  else if (hi >= 30) parts.push('Hot — stay hydrated.')
  return parts.join(' ')
}

const modelAmount = (m: ModelDay, u: Units) =>
  (m.snow ?? 0) >= 0.2 ? snowStr(m.snow ?? 0, u) : (m.precip ?? 0) >= 0.2 ? formatPrecip(m.precip ?? 0, u) : 'Dry'

/**
 * "How sure is this forecast?" for one day: the same four-model comparison as the main page,
 * for whichever day was tapped. Tap it to see what each model says.
 */
function DayConfidence({ modelDays, date, units }: { modelDays: ModelDay[][]; date: string; units: Units }) {
  const [open, setOpen] = useState(false)
  const i = modelDays.findIndex((d) => d[0]?.date === date)
  if (i < 0) return null
  const conf = judgeDay(modelDays, i, (c) => `${t(c, units)}°`)
  if (!conf) {
    return (
      <p className="dd-conf-note">
        <span className="sx-label">How sure is this forecast?</span>
        Only one of the big forecast models reaches this far ahead, so there’s nothing to compare it with yet. Treat it as a rough guide.
      </p>
    )
  }
  const bars = conf.level === 'high' ? 3 : conf.level === 'medium' ? 2 : 1
  return (
    <div className="dd-conf">
      <button type="button" className={`sx-conf is-${conf.level}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="sx-conf-meter" aria-hidden="true">
          {[0, 1, 2].map((k) => (
            <i key={k} className={k < bars ? 'on' : ''} />
          ))}
        </span>
        <span className="sx-conf-text">
          <span className="sx-label">How sure is this forecast?</span>
          <strong>{conf.headline}</strong>
          <span className="sx-insight-d">{conf.detail}</span>
        </span>
        <span className={`dd-conf-chev${open ? ' is-open' : ''}`} aria-hidden="true">›</span>
      </button>
      {open && (
        <>
          <div className="sx-mtable" role="table" aria-label="What each forecast model says">
            <div className="sx-mrow is-head" role="row">
              <span role="columnheader">Model</span>
              <span role="columnheader">High</span>
              <span role="columnheader">Low</span>
              <span role="columnheader">Precip</span>
            </div>
            {conf.models.map((m) => (
              <div key={m.model} className="sx-mrow" role="row">
                <span role="cell">{m.model}</span>
                <span role="cell">{m.hi == null ? '–' : `${t(m.hi, units)}°`}</span>
                <span role="cell">{m.lo == null ? '–' : `${t(m.lo, units)}°`}</span>
                <span role="cell">{modelAmount(m, units)}</span>
              </div>
            ))}
          </div>
          <p className="sx-muted dd-conf-foot">
            {conf.modelCount < 4
              ? `Only ${conf.modelCount} of the four big models reach this far ahead, so this is a rougher check than for the next few days.`
              : 'When the big weather models line up, the forecast is usually reliable. When they don’t, plans may need a backup.'}
          </p>
        </>
      )}
    </div>
  )
}

export function DayDetail({ w, index, units, modelDays }: { w: WeatherData; index: number; units: Units; modelDays?: ModelDay[][] | null }) {
  const d = w.daily
  const iso = d.time[index]
  const date = iso.slice(0, 10)
  const next = d.time[index + 1]?.slice(0, 10)

  // That day's hours (from the hourly forecast, when it reaches that far)
  const hours = w.hourly.time
    .map((h, k) => ({ h, k }))
    .filter(({ h }) => h.slice(0, 10) === date)
  const nightCodes = w.hourly.time
    .map((h, k) => ({ h, k }))
    .filter(({ h }) => (h.slice(0, 10) === date && Number(h.slice(11, 13)) >= 18) || (next && h.slice(0, 10) === next && Number(h.slice(11, 13)) < 6))
    .map(({ k }) => w.hourly.weather_code[k])
  const dayCode = d.weather_code[index]
  const nightCode = modeCode(nightCodes, dayCode)
  const dayLabel = shortLabel(dayCode, true)
  const nightLabel = shortLabel(nightCode, false)

  const snow = d.snowfall_sum?.[index] ?? 0
  const rain = (d.rain_sum?.[index] ?? 0) + (d.showers_sum?.[index] ?? 0)
  const pop = Math.round(d.precipitation_probability_max?.[index] ?? 0)
  const precipHours = Math.round(d.precipitation_hours?.[index] ?? 0)
  const amount = snow >= 0.1 ? snowStr(snow, units) : rain >= 0.1 ? formatPrecip(rain, units) : 'None'
  const amountKind = snow >= 0.1 && rain >= 0.1 ? 'Snow + rain' : snow >= 0.1 ? 'Snow' : rain >= 0.1 ? 'Rain' : 'Precipitation'
  const uv = d.uv_index_max?.[index] ?? 0
  const sunHours = (d.sunshine_duration?.[index] ?? 0) / 3600

  // Show every 2nd hour so the strip stays readable
  const strip = hours.filter((_, n) => n % 2 === 0)

  return (
    <div className="dd">
      <div className="dd-top">
        <div className="dd-half">
          <span className="sx-label">Day</span>
          <div className="dd-temp">
            <FilledIcon code={dayCode} size={52} />
            <span>{t(d.temperature_2m_max[index], units)}°</span>
          </div>
          <strong>{dayLabel}</strong>
        </div>
        <div className="dd-half">
          <span className="sx-label">Night</span>
          <div className="dd-temp">
            <FilledIcon code={nightCode} night size={52} />
            <span>{t(d.temperature_2m_min[index], units)}°</span>
          </div>
          <strong>{nightLabel}</strong>
        </div>
      </div>

      <p className="dd-summary">{daySummary(w, index, units, dayLabel, nightLabel)}</p>

      {modelDays && <DayConfidence modelDays={modelDays} date={date} units={units} />}

      <div className="dd-grid">
        <div className="dd-cell">
          <span className="dd-k">{snow >= 0.1 ? 'Snow' : rain >= 0.1 ? 'Rain' : 'Precip'} chance</span>
          <span className="dd-v"><PopIcon size={16} /> {pop}%</span>
          <span className="dd-s">{precipHours > 0 ? `About ${precipHours} h of it` : ' '}</span>
        </div>
        <div className="dd-cell">
          <span className="dd-k">{amountKind}</span>
          <span className="dd-v">{amount}</span>
          <span className="dd-s">{snow >= 0.1 && rain >= 0.1 ? `+ ${formatPrecip(rain, units)} rain` : 'Expected total'}</span>
        </div>
        <div className="dd-cell">
          <span className="dd-k">Wind</span>
          <span className="dd-v">{formatSpeed(d.wind_speed_10m_max?.[index] ?? 0, units)}</span>
          <span className="dd-s">{compass(d.wind_direction_10m_dominant?.[index] ?? 0)} · gusts {formatSpeed(d.wind_gusts_10m_max?.[index] ?? 0, units)}</span>
        </div>
        <div className="dd-cell">
          <span className="dd-k">Feels like</span>
          <span className="dd-v">{t(d.apparent_temperature_max?.[index] ?? d.temperature_2m_max[index], units)}°</span>
          <span className="dd-s">Low {t(d.apparent_temperature_min?.[index] ?? d.temperature_2m_min[index], units)}°</span>
        </div>
        <div className="dd-cell">
          <span className="dd-k">UV index</span>
          <span className="dd-v">{Math.round(uv)}</span>
          <span className="dd-s">{uvWord(uv)}</span>
        </div>
        <div className="dd-cell">
          <span className="dd-k">Sun</span>
          <span className="dd-v dd-v-sm">{d.sunrise?.[index] ? formatTime(d.sunrise[index], w.timezone) : '—'}</span>
          <span className="dd-s">Sets {d.sunset?.[index] ? formatTime(d.sunset[index], w.timezone) : '—'}{sunHours >= 0.5 ? ` · ${sunHours.toFixed(1)} h sun` : ''}</span>
        </div>
      </div>

      {strip.length > 0 && (
        <>
          <p className="sx-label dd-label">Through the day</p>
          <div className="dd-hours">
            {strip.map(({ h, k }) => (
              <div key={h} className="dd-hour">
                <span className="dd-hour-t">{formatHour(h, w.timezone).replace(/\s/g, '').toLowerCase()}</span>
                <FilledIcon code={w.hourly.weather_code[k]} night={w.hourly.is_day?.[k] === 0} size={28} />
                <span className="dd-hour-temp">{t(w.hourly.temperature_2m[k], units)}°</span>
                <span className="dd-hour-pop">{(w.hourly.precipitation_probability?.[k] ?? 0) >= 20 ? `${Math.round(w.hourly.precipitation_probability![k])}%` : ' '}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
