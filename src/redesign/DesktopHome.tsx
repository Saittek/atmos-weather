import type { WeatherData } from '../api/types'
import {
  convertTemp,
  formatDistance,
  formatHour,
  formatPressure,
  formatSpeed,
  formatTime,
  parseWeatherLocal,
  type Units,
} from '../utils/format'
import { moonPhase } from '../utils/moon'
import { FilledIcon, PopIcon } from './FilledIcon'
import { Icon } from './icons'
import { shortLabel } from './scene'

/* Desktop-only "Today" layout: current card + hourly cards on top, illustrated conditions row below. */

const t = (c: number, u: Units) => Math.round(convertTemp(c, u))
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const compass = (deg: number) => COMPASS[Math.round(((deg % 360) + 360) / 45) % 8]

export interface HourRow {
  key: string
  iso: string
  label: string
  code: number
  isDay: boolean
  temp: number
  feels: number
  pop: number
  wind: number
}

/** Index of the current hour in the hourly arrays */
export function currentHourIndex(w: WeatherData): number {
  const now = Date.now()
  const i = w.hourly.time.findIndex((iso) => parseWeatherLocal(iso, w.timezone) > now - 3600_000)
  return i < 0 ? 0 : i
}

export function buildHours(w: WeatherData, count: number): HourRow[] {
  const h = w.hourly
  const s = currentHourIndex(w)
  return h.time.slice(s, s + count).map((iso, i) => ({
    key: iso,
    iso,
    label: i === 0 ? 'Now' : formatHour(iso, w.timezone).replace(/\s/g, '').toLowerCase(),
    code: h.weather_code[s + i],
    isDay: h.is_day?.[s + i] === 1,
    temp: i === 0 ? w.current.temperature_2m : h.temperature_2m[s + i],
    feels: i === 0 ? w.current.apparent_temperature : h.apparent_temperature?.[s + i] ?? h.temperature_2m[s + i],
    pop: h.precipitation_probability?.[s + i] ?? 0,
    wind: h.wind_speed_10m?.[s + i] ?? 0,
  }))
}

/** One plain sentence for the next ~12 hours, e.g. "Partly cloudy this evening, becoming snow overnight." */
export function hourlySummary(hours: HourRow[]): string {
  const mode = (rows: HourRow[]) => {
    const m = new Map<string, number>()
    rows.forEach((r) => {
      const k = shortLabel(r.code, r.isDay)
      m.set(k, (m.get(k) ?? 0) + 1)
    })
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  }
  const first = hours.slice(0, 5)
  const later = hours.slice(6, 13)
  if (!first.length) return ''
  const hr = new Date().getHours()
  const part = hr < 12 ? 'this morning' : hr < 17 ? 'this afternoon' : 'this evening'
  const next = hr < 12 ? 'this afternoon' : hr < 17 ? 'tonight' : 'overnight'
  const a = mode(first)
  const b = later.length ? mode(later) : a
  const popMax = Math.max(...hours.slice(0, 13).map((r) => r.pop))
  const tail = popMax >= 40 ? ` Chance of precipitation up to ${Math.round(popMax)}%.` : ''
  if (a === b) return `${a} ${part} and ${next}.${tail}`
  return `${a} ${part}, becoming ${b.toLowerCase()} ${next}.${tail}`
}

/* ---------- Illustrations (all original, inline SVG) ---------- */

function MoonDisc({ phase }: { phase: number }) {
  // Lit fraction drawn with two arcs; phase 0 new → 0.5 full → 1 new
  const r = 26
  const lit = Math.cos(phase * 2 * Math.PI) // 1 new, -1 full
  const waxing = phase < 0.5
  const rx = Math.abs(lit) * r
  const sweepOuter = waxing ? 1 : 0
  const sweepInner = lit > 0 ? (waxing ? 0 : 1) : waxing ? 1 : 0
  const d = `M30 4 A${r} ${r} 0 0 ${sweepOuter} 30 56 A${rx} ${r} 0 0 ${sweepInner} 30 4z`
  return (
    <svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="30" r={r} fill="#283154" />
      <path d={d} fill="#ECE9DC" />
      <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,.25)" />
    </svg>
  )
}

function WindArt({ kmh }: { kmh: number }) {
  const sway = Math.min(14, 2 + kmh / 4)
  const dur = Math.max(0.9, 3.2 - kmh / 20)
  return (
    <svg width="96" height="64" viewBox="0 0 96 64" aria-hidden="true" className="dk-wind-art">
      <g className="dk-sway" style={{ ['--sway' as string]: `${sway}deg`, animationDuration: `${dur}s` }}>
        <path d="M62 10l-12 18h6l-9 13h7l-10 13h36l-10-13h7l-9-13h6z" fill="#2F9E6B" />
        <path d="M62 10l-6 9h12z" fill="#3DBA80" />
      </g>
      <rect x="60" y="54" width="4" height="8" rx="1" fill="#8A5A3B" />
      <g stroke="rgba(255,255,255,.75)" strokeWidth="2" strokeLinecap="round" fill="none" className="dk-gusts" style={{ animationDuration: `${dur * 1.4}s` }}>
        <path d="M6 22h22a5 5 0 1 0-5-5" />
        <path d="M2 34h30" />
        <path d="M10 46h18a4 4 0 1 1-4 4" />
      </g>
    </svg>
  )
}

function PressureGauge({ hpa }: { hpa: number }) {
  const min = 970
  const max = 1050
  const f = Math.min(1, Math.max(0, (hpa - min) / (max - min)))
  const a = Math.PI * (1 - f)
  const nx = 50 + Math.cos(a) * 30
  const ny = 50 - Math.sin(a) * 30
  return (
    <svg width="104" height="60" viewBox="0 0 100 58" aria-hidden="true">
      <defs>
        <linearGradient id="dk-pg" x1="0" x2="1">
          <stop offset="0" stopColor="#5AA9F0" />
          <stop offset="0.5" stopColor="#F5C451" />
          <stop offset="1" stopColor="#F07258" />
        </linearGradient>
      </defs>
      <path d="M10 50a40 40 0 0 1 80 0" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="10" strokeLinecap="round" />
      <path d="M10 50a40 40 0 0 1 80 0" fill="none" stroke="url(#dk-pg)" strokeWidth="10" strokeLinecap="round" />
      <line x1="50" y1="50" x2={nx} y2={ny} stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="50" r="5" fill="#fff" />
    </svg>
  )
}

function HumidityDrop({ pct }: { pct: number }) {
  const fill = 52 - (Math.min(100, Math.max(0, pct)) / 100) * 44
  return (
    <svg width="48" height="60" viewBox="0 0 48 60" aria-hidden="true">
      <defs>
        <clipPath id="dk-drop">
          <path d="M24 4C24 4 6 26 6 38a18 18 0 0 0 36 0C42 26 24 4 24 4z" />
        </clipPath>
      </defs>
      <path d="M24 4C24 4 6 26 6 38a18 18 0 0 0 36 0C42 26 24 4 24 4z" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.35)" />
      <rect x="0" y={fill} width="48" height="60" fill="#4DA3F0" clipPath="url(#dk-drop)" />
      <ellipse cx="17" cy="36" rx="3" ry="6" fill="rgba(255,255,255,.55)" clipPath="url(#dk-drop)" />
    </svg>
  )
}

function VisibilityArt({ meters }: { meters: number }) {
  const f = Math.min(1, Math.max(0.08, meters / 24000))
  const w = 18 + f * 74
  return (
    <svg width="104" height="40" viewBox="0 0 104 40" aria-hidden="true">
      <defs>
        <linearGradient id="dk-beam" x1="0" x2="1">
          <stop offset="0" stopColor="#5AA9F0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#5AA9F0" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <path d={`M14 20L${14 + w} 6V34z`} fill="url(#dk-beam)" />
      <path d="M2 20c4-6 8-8 12-8s8 2 12 8c-4 6-8 8-12 8s-8-2-12-8z" fill="#fff" />
      <circle cx="14" cy="20" r="4" fill="#0f172a" />
    </svg>
  )
}

function UvScale({ uv }: { uv: number }) {
  const f = Math.min(1, uv / 11)
  return (
    <div className="dk-uv" aria-hidden="true">
      <span className="dk-uv-bar" />
      <span className="dk-uv-dot" style={{ left: `${f * 100}%` }} />
    </div>
  )
}

const uvWord = (uv: number) => (uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme')
const humidWord = (dew: number) => (dew < 10 ? 'Dry' : dew < 16 ? 'Comfortable' : dew < 20 ? 'Humid' : 'Muggy')

/* ---------- Page sections ---------- */

export function DesktopHome({
  w,
  units,
  code,
  isDay,
  label,
  hi,
  lo,
  headsUp,
  onHeadsUp,
  onFullHours,
}: {
  w: WeatherData
  units: Units
  code: number
  isDay: boolean
  label: string
  hi: number
  lo: number
  headsUp: { text: string; alert: boolean } | null
  onHeadsUp: () => void
  onFullHours: () => void
}) {
  const c = w.current
  const hours = buildHours(w, 13)
  const idx = currentHourIndex(w)
  const h = w.hourly
  const pressPast = h.pressure_msl?.[Math.max(0, idx - 3)]
  const trend = pressPast == null ? '' : c.pressure_msl - pressPast > 0.8 ? '↑' : c.pressure_msl - pressPast < -0.8 ? '↓' : '→'
  const trendWord = trend === '↑' ? 'Rising' : trend === '↓' ? 'Falling' : trend ? 'Steady' : ''
  const dew = h.dew_point_2m?.[idx] ?? c.temperature_2m - (100 - c.relative_humidity_2m) / 5
  const vis = h.visibility?.[idx]
  const uv = h.uv_index?.[idx] ?? 0
  const uvMax = w.daily.uv_index_max?.[0] ?? uv
  const moon = moonPhase()
  const sunrise = w.daily.sunrise?.[0]
  const sunset = w.daily.sunset?.[0]
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const press = formatPressure(c.pressure_msl, units === 'metric' ? 'metric' : 'imperial')
  const pressMetric = units === 'metric' ? `${(c.pressure_msl / 10).toFixed(1)} kPa` : press

  return (
    <div className="dk">
      <section className="dk-now sx-glass" aria-label="Current conditions">
        <div className="dk-now-main">
          <FilledIcon code={code} night={!isDay} size={84} />
          <span className="dk-now-temp">
            {t(c.temperature_2m, units)}
            <sup>°{units === 'metric' ? 'C' : 'F'}</sup>
          </span>
          <div className="dk-now-side">
            <strong>{label}</strong>
            <span>Feels like {t(c.apparent_temperature, units)}°</span>
            <span>
              H {t(hi, units)}° · L {t(lo, units)}°
            </span>
          </div>
        </div>
        {headsUp && (
          <button type="button" className={`dk-heads${headsUp.alert ? ' is-alert' : ''}`} onClick={onHeadsUp} disabled={!headsUp.alert}>
            <span className="dk-heads-ico">{headsUp.alert ? <Icon.warn /> : <Icon.sparkle />}</span>
            <span className="dk-heads-text">{headsUp.text}</span>
            {headsUp.alert && <Icon.chevron />}
          </button>
        )}
      </section>

      <section className="dk-hourly" aria-label="Hourly">
        <div className="dk-head">
          <h2>Hourly</h2>
          <button type="button" className="dk-pill" onClick={onFullHours}>
            Full 72 hours <Icon.chevron size={14} />
          </button>
        </div>
        <div className="dk-hours">
          {hours.slice(0, 6).map((r) => (
            <div key={r.key} className="dk-hour sx-glass">
              <span className="dk-hour-t">{r.label}</span>
              <FilledIcon code={r.code} night={!r.isDay} size={36} />
              <span className="dk-hour-temp">{t(r.temp, units)}°</span>
              <span className="dk-hour-feels">Feels {t(r.feels, units)}°</span>
              <span className="dk-hour-pop">
                <PopIcon size={15} /> {Math.round(r.pop)}%
              </span>
            </div>
          ))}
        </div>
        <p className="dk-summary sx-glass">{hourlySummary(hours)}</p>
      </section>

      <section className="dk-conds" aria-label="Today's conditions">
        <h2>Today’s conditions</h2>
        <div className="dk-tiles">
          <div className="dk-tile sx-glass">
            <span className="dk-k">{today}</span>
            <div className="dk-art">
              <MoonDisc phase={moon.phase} />
            </div>
            <span className="dk-s">{moon.name}</span>
            <div className="dk-sun">
              <span>
                Sunrise<b>{sunrise ? formatTime(sunrise, w.timezone) : '—'}</b>
              </span>
              <span>
                Sunset<b>{sunset ? formatTime(sunset, w.timezone) : '—'}</b>
              </span>
            </div>
          </div>

          <div className="dk-tile sx-glass">
            <span className="dk-k">Wind</span>
            <span className="dk-v">
              {formatSpeed(c.wind_speed_10m, units)} <small>{compass(c.wind_direction_10m)}</small>
            </span>
            <div className="dk-art">
              <WindArt kmh={c.wind_speed_10m} />
            </div>
            <span className="dk-s">Gusts {formatSpeed(c.wind_gusts_10m, units)}</span>
          </div>

          <div className="dk-tile sx-glass">
            <span className="dk-k">Pressure</span>
            <span className="dk-v">
              {pressMetric} <small>{trend}</small>
            </span>
            <div className="dk-art">
              <PressureGauge hpa={c.pressure_msl} />
            </div>
            <span className="dk-s">{trendWord ? `${trendWord} over 3 hours` : 'Sea level'}</span>
          </div>

          <div className="dk-tile sx-glass">
            <span className="dk-k">Humidity</span>
            <span className="dk-v">{Math.round(c.relative_humidity_2m)}%</span>
            <div className="dk-art dk-art-row">
              <HumidityDrop pct={c.relative_humidity_2m} />
              <ul className="dk-scale" aria-hidden="true">
                {['Muggy', 'Humid', 'Comfortable', 'Dry'].map((x) => (
                  <li key={x} className={humidWord(dew) === x ? 'is-on' : ''}>
                    {x}
                  </li>
                ))}
              </ul>
            </div>
            <span className="dk-s">Dew point {t(dew, units)}°</span>
          </div>

          <div className="dk-tile sx-glass">
            <span className="dk-k">Visibility</span>
            <span className="dk-v">{vis != null ? formatDistance(vis, units) : '—'}</span>
            <div className="dk-art">
              <VisibilityArt meters={vis ?? 24000} />
            </div>
            <span className="dk-s">{vis == null ? ' ' : vis >= 10000 ? 'Clear view' : vis >= 4000 ? 'Some haze' : vis >= 1000 ? 'Reduced' : 'Very poor'}</span>
          </div>

          <div className="dk-tile sx-glass">
            <span className="dk-k">UV index</span>
            <span className="dk-v">
              {Math.round(uv)} <small>{uvWord(uv)}</small>
            </span>
            <div className="dk-art">
              <UvScale uv={uv} />
            </div>
            <span className="dk-s">Today’s peak {Math.round(uvMax)} · {uvWord(uvMax)}</span>
          </div>
        </div>
      </section>
    </div>
  )
}

/* ---------- Full 72-hour list (sheet body) ---------- */

export function HourList({ w, units }: { w: WeatherData; units: Units }) {
  const rows = buildHours(w, 72)
  let lastDay = ''
  return (
    <ul className="dk-hourlist">
      {rows.map((r, i) => {
        const day = new Date(parseWeatherLocal(r.iso, w.timezone)).toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          timeZone: w.timezone,
        })
        const showDay = day !== lastDay
        lastDay = day
        return (
          <li key={r.key}>
            {showDay && <p className="sx-label dk-hourlist-day">{i === 0 ? `Today · ${day}` : day}</p>}
            <div className="dk-hourrow">
              <span className="dk-hr-t">{r.label === 'Now' ? 'Now' : r.label}</span>
              <FilledIcon code={r.code} night={!r.isDay} size={28} />
              <span className="dk-hr-temp">{t(r.temp, units)}°</span>
              <span className="dk-hr-feels">Feels {t(r.feels, units)}°</span>
              <span className="dk-hr-pop">
                <PopIcon size={14} /> {Math.round(r.pop)}%
              </span>
              <span className="dk-hr-wind">{formatSpeed(r.wind, units)}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
