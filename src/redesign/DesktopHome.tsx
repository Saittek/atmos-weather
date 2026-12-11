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

export type TreeSeason = 'christmas' | 'winter' | 'spring' | 'summer' | 'fall'

/** Season for the wind tree. December is always Christmas; seasons flip south of the equator. */
export function treeSeason(lat: number, date = new Date()): TreeSeason {
  const m = date.getMonth() // 0 = Jan
  if (m === 11) return 'christmas'
  const north = lat >= 0
  const winter = north ? [0, 1] : [5, 6, 7]
  const spring = north ? [2, 3, 4] : [8, 9, 10]
  const summer = north ? [5, 6, 7] : [0, 1]
  if (winter.includes(m)) return 'winter'
  if (spring.includes(m)) return 'spring'
  if (summer.includes(m)) return 'summer'
  return 'fall'
}

const PINE = 'M62 10l-12 18h6l-9 13h7l-10 13h36l-10-13h7l-9-13h6z'

function SeasonTree({ season, snowGround }: { season: TreeSeason; snowGround: boolean }) {
  const ground = snowGround ? '#EEF3FA' : season === 'fall' ? '#A0673A' : '#3F8F5A'
  if (season === 'christmas' || season === 'winter') {
    return (
      <>
        <ellipse cx="60" cy="61" rx="34" ry="3" fill={ground} />
        <rect x="60" y="53" width="4" height="8" rx="1" fill="#8A5A3B" />
        <g className="dk-sway-target">
          <path d={PINE} fill={season === 'christmas' ? '#2F9E6B' : '#2E7D5B'} />
          {season === 'winter' && (
            <g fill="#F4F8FF">
              <path d="M62 10l-5 7.5h10z" />
              <path d="M50 28h24l-3 3h-18z" opacity="0.95" />
              <path d="M47 41h30l-3 3h-24z" opacity="0.95" />
              <path d="M44 54h36l-2 2h-32z" />
            </g>
          )}
          {season === 'christmas' && (
            <>
              <path d="M51 24q11 6 22 1M48 37q14 7 28 1M45 50q17 7 34 0" fill="none" stroke="#F5C451" strokeWidth="1.2" opacity="0.8" />
              <g>
                {[
                  [56, 24, '#E5484D'], [67, 29, '#5AA9F0'], [54, 36, '#F5C451'], [70, 40, '#E5484D'],
                  [60, 44, '#5AA9F0'], [50, 49, '#F5C451'], [66, 51, '#E5484D'], [75, 50, '#F5C451'],
                ].map(([x, y, c], i) => (
                  <circle key={i} cx={x as number} cy={y as number} r="2.1" fill={c as string} className="dk-twinkle" style={{ animationDelay: `${(i * 0.37) % 1.6}s` }} />
                ))}
              </g>
              <path d="M62 3.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#F5C451" className="dk-star" />
            </>
          )}
        </g>
      </>
    )
  }
  const leaf = season === 'summer' ? ['#3DBA80', '#2F9E6B', '#47C98A'] : season === 'spring' ? ['#8EDC9B', '#6CCB84', '#A5E6AE'] : ['#F08A3C', '#D9534F', '#F5C451']
  return (
    <>
      <ellipse cx="60" cy="61" rx="34" ry="3" fill={ground} />
      <path d="M60 61V40l-5-6M64 61V38l5-5" stroke="#8A5A3B" strokeWidth="4" strokeLinecap="round" fill="none" />
      <g className="dk-sway-target">
        <circle cx="52" cy="32" r="10" fill={leaf[1]} />
        <circle cx="72" cy="32" r="10" fill={leaf[1]} />
        <circle cx="62" cy="24" r="14" fill={leaf[0]} />
        <circle cx="62" cy="36" r="11" fill={leaf[2]} />
        {season === 'spring' &&
          [[55, 22], [68, 19], [60, 31], [73, 34], [50, 35], [65, 40]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.8" fill="#F9A8D4" />
          ))}
        {season === 'summer' && <circle cx="56" cy="19" r="4" fill="rgba(255,255,255,.18)" />}
      </g>
      {season === 'fall' &&
        [0, 1, 2].map((i) => (
          <path key={i} d="M0 0q3-3 6 0q-3 3-6 0z" fill={leaf[i]} className="dk-leaf" style={{ animationDelay: `${i * 1.1}s`, ['--lx' as string]: `${70 + i * 6}px`, ['--ly' as string]: `${26 + i * 5}px` }} />
        ))}
    </>
  )
}

function WindArt({ kmh, lat, coldNow }: { kmh: number; lat: number; coldNow: boolean }) {
  const season = treeSeason(lat)
  const sway = Math.min(14, 2 + kmh / 4)
  const dur = Math.max(0.9, 3.2 - kmh / 20)
  const snowGround = season === 'winter' || (season === 'christmas' && (lat >= 0 || coldNow))
  const label = { christmas: 'Christmas tree', winter: 'Snowy pine', spring: 'Spring tree', summer: 'Summer tree', fall: 'Autumn tree' }[season]
  return (
    <svg width="96" height="66" viewBox="0 0 96 66" role="img" aria-label={`${label} swaying in the wind`} className={`dk-wind-art dk-season-${season}`} style={{ ['--sway' as string]: `${sway}deg`, ['--sway-dur' as string]: `${dur}s` }}>
      <SeasonTree season={season} snowGround={snowGround} />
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

  return (
    <section className={`dk-conds${className ? ` ${className}` : ''}`} aria-label="Today's conditions">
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
            <WindArt kmh={c.wind_speed_10m} lat={w.latitude} coldNow={c.temperature_2m <= 1} />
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
        {aqi != null && (
          <div className="dk-tile sx-glass">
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
        )}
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
