import { useId } from 'react'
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
import { BigTemp } from './BigTemp'
import { useExtras } from './insights/extras'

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

/**
 * Windsock: sticks out further the stronger the wind, points the way the wind is blowing
 * (left or right on screen) and flutters faster in stronger wind.
 */
function Windsock({ kmh, fromDeg }: { kmh: number; fromDeg: number }) {
  // Droops straight down in calm air, fully out by about 30 km/h
  const droop = Math.max(0, 78 - kmh * 2.6)
  // Blowing toward the east half → sock points right; toward the west half → mirrored
  const towardDeg = (fromDeg + 180) % 360
  const pointsLeft = towardDeg > 180 && towardDeg < 360
  const L = 58
  const segs = 5
  const half = (x: number) => 8 - 3.6 * (x / L)
  const flutter = Math.max(0.35, 1.6 - kmh / 30)
  return (
    <svg
      width="96"
      height="66"
      viewBox="0 0 96 66"
      role="img"
      aria-label={`Windsock showing ${kmh < 5 ? 'calm air' : kmh < 20 ? 'a light wind' : kmh < 40 ? 'a strong wind' : 'a very strong wind'}`}
      className="dk-sock-art"
    >
      <g transform={pointsLeft ? 'translate(96 0) scale(-1 1)' : undefined}>
        {/* wind streaks on the upwind side */}
        {kmh >= 5 && (
          <g stroke="rgba(255,255,255,.6)" strokeWidth="1.8" strokeLinecap="round" fill="none" className="dk-streaks" style={{ animationDuration: `${Math.max(0.8, 2.4 - kmh / 25)}s` }}>
            <path d="M30 20h16" />
            <path d="M36 30h20" />
            <path d="M30 40h12" />
          </g>
        )}
        <ellipse cx="14" cy="62" rx="10" ry="2.2" fill="rgba(255,255,255,.18)" />
        <rect x="12.6" y="8" width="2.8" height="54" rx="1.4" fill="#d5dce8" />
        <circle cx="14" cy="8" r="2.4" fill="#eef2f8" />
        <g transform={`rotate(${droop.toFixed(1)} 15 13)`}>
          <g className="dk-sock" style={{ animationDuration: `${flutter.toFixed(2)}s` }}>
            {Array.from({ length: segs }, (_, i) => {
              const x0 = (i / segs) * L
              const x1 = ((i + 1) / segs) * L
              const a = half(x0)
              const b = half(x1)
              return (
                <path
                  key={i}
                  d={`M${15 + x0} ${13 - a}L${15 + x1} ${13 - b}L${15 + x1} ${13 + b}L${15 + x0} ${13 + a}Z`}
                  fill={i % 2 === 0 ? '#F26B3A' : '#F7F3EC'}
                />
              )
            })}
            <ellipse cx="15" cy="13" rx="2" ry="8" fill="#c94f25" />
          </g>
        </g>
      </g>
    </svg>
  )
}

function PressureGauge({ hpa }: { hpa: number }) {
  const id = useId().replace(/:/g, '')
  const min = 970
  const max = 1050
  const f = Math.min(1, Math.max(0, (hpa - min) / (max - min)))
  const a = Math.PI * (1 - f)
  const nx = 50 + Math.cos(a) * 30
  const ny = 50 - Math.sin(a) * 30
  return (
    <svg width="104" height="60" viewBox="0 0 100 58" aria-hidden="true">
      <defs>
        <linearGradient id={`pg${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#5AA9F0" />
          <stop offset="0.5" stopColor="#F5C451" />
          <stop offset="1" stopColor="#F07258" />
        </linearGradient>
      </defs>
      <path d="M10 50a40 40 0 0 1 80 0" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="10" strokeLinecap="round" />
      <path d="M10 50a40 40 0 0 1 80 0" fill="none" stroke={`url(#pg${id})`} strokeWidth="10" strokeLinecap="round" />
      <line x1="50" y1="50" x2={nx} y2={ny} stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="50" r="5" fill="#fff" />
    </svg>
  )
}

/** Ring that fills with the humidity, around a water drop with a gently moving water line */
function HumidityRing({ pct }: { pct: number }) {
  const id = useId().replace(/:/g, '')
  const p = Math.min(100, Math.max(0, pct)) / 100
  const r = 26
  const C = 2 * Math.PI * r
  const level = 44 - p * 30 // water line inside the drop (y)
  return (
    <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <linearGradient id={`hum${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#4DA3F0" />
          <stop offset="1" stopColor="#8FD3FF" />
        </linearGradient>
        <clipPath id={`hd${id}`}>
          <path d="M36 16C36 16 25 29 25 37a11 11 0 0 0 22 0C47 29 36 16 36 16z" />
        </clipPath>
      </defs>
      <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="6" />
      <circle
        cx="36"
        cy="36"
        r={r}
        fill="none"
        stroke={`url(#hum${id})`}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={`${(C * p).toFixed(1)} ${C.toFixed(1)}`}
        transform="rotate(-90 36 36)"
      />
      <path d="M36 16C36 16 25 29 25 37a11 11 0 0 0 22 0C47 29 36 16 36 16z" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.4)" strokeWidth="1" />
      <g clipPath={`url(#hd${id})`}>
        <path className="dk-hwave" d={`M14 ${level} q5 -2.5 10 0 t10 0 t10 0 t10 0 t10 0 V60 H14 Z`} fill="#4DA3F0" />
        <ellipse cx="32" cy="35" rx="1.8" ry="4" fill="rgba(255,255,255,.55)" />
      </g>
    </svg>
  )
}

/** A prairie road running to the horizon; the far end fades into fog as visibility drops */
function VisibilityRoad({ meters }: { meters: number }) {
  const id = useId().replace(/:/g, '')
  const f = Math.min(1, Math.max(0, meters / 20000)) // 1 = clear view
  const fog = 1 - f
  return (
    <svg width="112" height="60" viewBox="0 0 112 60" aria-hidden="true">
      <defs>
        <linearGradient id={`fog${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9eef6" stopOpacity={Math.min(1, 0.15 + fog * 0.95)} />
          <stop offset="0.55" stopColor="#e9eef6" stopOpacity={Math.min(1, fog * 0.8)} />
          <stop offset="1" stopColor="#e9eef6" stopOpacity={fog * 0.25} />
        </linearGradient>
        <clipPath id={`rc${id}`}>
          <rect x="0" y="0" width="112" height="60" rx="12" />
        </clipPath>
      </defs>
      <g clipPath={`url(#rc${id})`}>
        <rect x="0" y="0" width="112" height="24" fill="rgba(124,196,255,.22)" />
        {/* far hills and a little elevator on the horizon */}
        <path d="M0 24 C 20 19, 34 20, 50 23 S 86 18, 112 22 V26 H0Z" fill="rgba(20,32,58,.55)" />
        <path d="M84 24V15h3v-2l2-2 2 2v2h2v9z" fill="rgba(20,32,58,.7)" />
        <rect x="0" y="24" width="112" height="36" fill="rgba(210,224,240,.22)" />
        <path d="M50 24 L60 24 L96 60 L14 60 Z" fill="#3a4660" />
        <path d="M55 26 L55 31 M55 35 L55 41 M55 45 L55 53" stroke="#F5C451" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M30 60 L50 24 M80 60 L60 24" stroke="rgba(255,255,255,.55)" strokeWidth="1" />
        <rect x="0" y="0" width="112" height="60" fill={`url(#fog${id})`} />
      </g>
    </svg>
  )
}

const UV_LEVELS = [
  { max: 3, name: 'Low', color: '#3fbf6a' },
  { max: 6, name: 'Moderate', color: '#f5c451' },
  { max: 8, name: 'High', color: '#f08a3c' },
  { max: 11, name: 'Very high', color: '#e5484d' },
  { max: Infinity, name: 'Extreme', color: '#a855f7' },
]
const uvLevel = (uv: number) => UV_LEVELS.findIndex((l) => uv < l.max)

/** Sun tinted by the UV level, over a five-step scale with the current level lit */
function UvArt({ uv }: { uv: number }) {
  const li = uvLevel(uv)
  const col = UV_LEVELS[li].color
  return (
    <div className="dk-uvart" aria-hidden="true">
      <svg width="40" height="40" viewBox="0 0 40 40">
        <g stroke={col} strokeWidth="2.4" strokeLinecap="round" className="dk-uvrays">
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2
            return <line key={i} x1={20 + Math.cos(a) * 13} y1={20 + Math.sin(a) * 13} x2={20 + Math.cos(a) * 18} y2={20 + Math.sin(a) * 18} />
          })}
        </g>
        <circle cx="20" cy="20" r="9" fill={col} style={{ filter: `drop-shadow(0 0 6px ${col})` }} />
      </svg>
      <div className="dk-uvsteps">
        {UV_LEVELS.map((l, i) => (
          <span key={l.name} className={i === li ? 'is-on' : ''} style={{ background: l.color }} />
        ))}
      </div>
    </div>
  )
}

const uvWord = (uv: number) => UV_LEVELS[uvLevel(uv)].name
/** How the air feels: by dew point when it's warm enough to feel sticky, otherwise by relative humidity */
const humidWord = (dew: number, rh: number) =>
  dew >= 16 ? (dew < 20 ? 'Humid' : 'Muggy') : dew >= 10 ? 'Comfortable' : rh < 35 ? 'Dry' : rh < 70 ? 'Comfortable' : 'Damp'
const HUMID_TONE: Record<string, string> = { Dry: 'is-dry', Comfortable: 'is-ok', Damp: 'is-damp', Humid: 'is-humid', Muggy: 'is-muggy' }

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
  const [{ tempColour }] = useExtras()

  return (
    <div className="dk">
      <section className="dk-now sx-glass" aria-label="Current conditions">
        <div className="dk-now-main">
          <FilledIcon code={code} night={!isDay} size={84} />
          <BigTemp className="dk-now-temp" celsius={c.temperature_2m} coloured={tempColour} depth={6}>
            {t(c.temperature_2m, units)}
            <sup>°{units === 'metric' ? 'C' : 'F'}</sup>
          </BigTemp>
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

      <ConditionsTiles w={w} units={units} />
    </div>
  )
}

/* ---------- Today's conditions (desktop grid, phone swipe row) ---------- */

function aqiWord(aqi: number) {
  if (aqi <= 50) return 'Good'
  if (aqi <= 100) return 'Moderate'
  if (aqi <= 150) return 'Sensitive'
  if (aqi <= 200) return 'Unhealthy'
  return 'Very poor'
}

export function ConditionsTiles({
  w,
  units,
  aqi,
  className,
}: {
  w: WeatherData
  units: Units
  /** US AQI; adds an air quality card when given */
  aqi?: number | null
  className?: string
}) {
  const c = w.current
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

  // When today's UV peaks (hourly values for today's date)
  const day0 = w.daily.time?.[0] ?? ''
  let peakIdx = -1
  h.time.forEach((iso, i) => {
    if (!iso.startsWith(day0)) return
    if (peakIdx < 0 || (h.uv_index?.[i] ?? 0) > (h.uv_index?.[peakIdx] ?? 0)) peakIdx = i
  })
  const peakAt = peakIdx >= 0 ? formatHour(h.time[peakIdx], w.timezone) : ''
  const humid = humidWord(dew, c.relative_humidity_2m)

  const windTile = (
    <div key="wind" className="dk-tile sx-glass">
      <span className="dk-k">Wind</span>
      <span className="dk-v">
        {formatSpeed(c.wind_speed_10m, units)} <small>{compass(c.wind_direction_10m)}</small>
      </span>
      <div className="dk-art">
        <Windsock kmh={c.wind_speed_10m} fromDeg={c.wind_direction_10m} />
      </div>
      <span className="dk-s">Gusts {formatSpeed(c.wind_gusts_10m, units)}</span>
    </div>
  )

  const visTile = (
    <div key="vis" className="dk-tile sx-glass">
      <span className="dk-k">Visibility</span>
      <span className="dk-v">{vis != null ? formatDistance(vis, units) : '—'}</span>
      <div className="dk-art">
        <VisibilityRoad meters={vis ?? 24000} />
      </div>
      <span className="dk-s">{vis == null ? ' ' : vis >= 10000 ? 'Clear view' : vis >= 4000 ? 'Some haze' : vis >= 1000 ? 'Reduced — drive with care' : 'Very poor — fog or blowing snow'}</span>
    </div>
  )

  const uvTile = (
    <div key="uv" className="dk-tile sx-glass">
      <span className="dk-k">UV index</span>
      <span className="dk-v">
        {Math.round(uv)} <small>{uvWord(uv)}</small>
      </span>
      <div className="dk-art">
        <UvArt uv={uv} />
      </div>
      <span className="dk-s">
        {uvMax < 1 ? 'Low all day' : `Peaks at ${Math.round(uvMax)}${peakAt ? ` around ${peakAt}` : ''}`}
      </span>
    </div>
  )

  const aqiTile =
    aqi != null ? (
      <div key="aqi" className="dk-tile sx-glass">
        <span className="dk-k">Air quality</span>
        <span className="dk-v">
          {Math.round(aqi)} <small>{aqiWord(aqi)}</small>
        </span>
        <div className="dk-art">
          <div className="dk-uv" aria-hidden="true">
            <div className="dk-uv-bar dk-aqi-bar" />
            <div className="dk-uv-dot" style={{ left: `${Math.min(100, (aqi / 300) * 100)}%` }} />
          </div>
        </div>
        <span className="dk-s">{aqi <= 50 ? 'Fresh air' : aqi <= 100 ? 'Fine for most people' : 'Limit time outside'}</span>
      </div>
    ) : null

  const sunMoonTile = (
    <div key="sun" className="dk-tile sx-glass">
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
  )

  const humidTile = (
    <div key="hum" className="dk-tile sx-glass">
      <span className="dk-k">Humidity</span>
      <span className="dk-v">
        {Math.round(c.relative_humidity_2m)}% <span className={`dk-pill-tone ${HUMID_TONE[humid]}`}>{humid}</span>
      </span>
      <div className="dk-art">
        <HumidityRing pct={c.relative_humidity_2m} />
      </div>
      <span className="dk-s">Dew point {t(dew, units)}°</span>
    </div>
  )

  const pressTile = (
    <div key="press" className="dk-tile sx-glass">
      <span className="dk-k">Pressure</span>
      <span className="dk-v">
        {pressMetric} <small>{trend}</small>
      </span>
      <div className="dk-art">
        <PressureGauge hpa={c.pressure_msl} />
      </div>
      <span className="dk-s">{trendWord ? `${trendWord} over 3 hours` : 'Sea level'}</span>
    </div>
  )

  // Most useful first: wind and visibility (wind chill, blowing snow, driving), then sun
  // exposure and air, then sunrise/sunset and moon, humidity, and pressure last.
  return (
    <section className={`dk-conds${className ? ` ${className}` : ''}`} aria-label="Today's conditions">
      <h2>Today’s conditions</h2>
      <div className="dk-tiles">
        {windTile}
        {visTile}
        {uvTile}
        {aqiTile}
        {sunMoonTile}
        {humidTile}
        {pressTile}
      </div>
    </section>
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
