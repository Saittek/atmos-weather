import type { WeatherData } from '../api/types'
import type { Units } from '../utils/format'
import { convertTemp, formatPrecip, formatSnow, formatSpeed, formatTime, hasPrecipMm, hasSnowCm } from '../utils/format'
import { FilledIcon } from './FilledIcon'
import { shortLabel } from './scene'

/**
 * Wide screens: the whole forecast as one vertical list, one detailed line per day
 * (conditions, a low-to-high bar, rain or snow, wind, UV and the sun).
 */
type Row = { key: string; label: string; date: string; code: number; nightCode: number; hi: number; lo: number; pop: number }

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const compass = (deg: number) => COMPASS[Math.round(((deg % 360) + 360) / 45) % 8]
const t = (c: number, u: Units) => Math.round(convertTemp(c, u))
const uvWord = (uv: number) => (uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme')

export function DayListWide({ w, rows, units, onPick }: { w: WeatherData; rows: Row[]; units: Units; onPick: (r: Row, i: number) => void }) {
  const d = w.daily
  const min = Math.min(...rows.map((r) => r.lo))
  const max = Math.max(...rows.map((r) => r.hi))
  const span = Math.max(1, max - min)
  return (
    <ol className="sx-dw">
      {rows.map((r, i) => {
        const snow = d.snowfall_sum?.[i] ?? 0
        const rain = (d.rain_sum?.[i] ?? 0) + (d.showers_sum?.[i] ?? 0)
        const wind = d.wind_speed_10m_max?.[i]
        const gust = d.wind_gusts_10m_max?.[i]
        const dir = d.wind_direction_10m_dominant?.[i]
        const uv = d.uv_index_max?.[i]
        const rise = d.sunrise?.[i]
        const set = d.sunset?.[i]
        const amount = hasSnowCm(snow) ? `${formatSnow(snow, units)} snow` : hasPrecipMm(rain) ? `${formatPrecip(rain, units)} rain` : 'Dry'
        const left = ((r.lo - min) / span) * 100
        const width = Math.max(4, ((r.hi - r.lo) / span) * 100)
        return (
          <li key={r.key}>
            <button
              type="button"
              className="sx-dw-row"
              onClick={() => onPick(r, i)}
              aria-label={`${r.label} ${r.date}: ${shortLabel(r.code)}, high ${t(r.hi, units)}°, low ${t(r.lo, units)}°. ${Math.round(r.pop)}% chance of precipitation, ${amount.toLowerCase()}. Open the day.`}
            >
              <span className="sx-dw-when">
                <b>{r.label}</b>
                <small>{r.date}</small>
              </span>
              <span className="sx-dw-cond">
                <FilledIcon code={r.code} size={34} />
                <span>
                  {shortLabel(r.code)}
                  <small>Night: {shortLabel(r.nightCode, false).toLowerCase()}</small>
                </span>
              </span>
              <span className="sx-dw-range">
                <span className="sx-dw-lo">{t(r.lo, units)}°</span>
                <span className="sx-dw-bar" aria-hidden="true">
                  <i style={{ left: `${left}%`, width: `${width}%` }} />
                </span>
                <span className="sx-dw-hi">{t(r.hi, units)}°</span>
              </span>
              <span className="sx-dw-cell">
                <b>{Math.round(r.pop)}%</b>
                <small>{amount}</small>
              </span>
              <span className="sx-dw-cell">
                <b>{wind != null ? formatSpeed(wind, units) : '—'}</b>
                <small>{dir != null ? `${compass(dir)} · ` : ''}gusts {gust != null ? formatSpeed(gust, units) : '—'}</small>
              </span>
              <span className="sx-dw-cell sx-dw-uv">
                <b>UV {uv != null ? Math.round(uv) : '—'}</b>
                <small>{uv != null ? uvWord(uv) : ''}</small>
              </span>
              <span className="sx-dw-cell sx-dw-sun">
                <b>Rises {rise ? formatTime(rise, w.timezone) : '—'}</b>
                <small>Sets {set ? formatTime(set, w.timezone) : '—'}</small>
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
