import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useWeather } from '../hooks/useWeather'
import { usePullToRefresh } from '../hooks/usePullToRefresh'
import { searchLocations, formatLocationLabel } from '../api/weather'
import type { LocationResult, WeatherAlert, WeatherData } from '../api/types'
import { filterActiveAlerts } from '../utils/activeAlerts'
import { willIGetWet } from '../utils/wetSummary'
import { effectiveWeatherCode, getWeatherInfo } from '../utils/weatherCodes'
import {
  convertTemp,
  formatHour,
  formatSpeed,
  formatSnow,
  formatTime,
  parseWeatherLocal,
  type Units,
} from '../utils/format'
import { SkyBackground } from './SkyBackground'
import { BigTemp } from './BigTemp'
import { sceneFor, withWind, isSevereWarning, shortLabel, type SceneKey } from './scene'
import { Icon, WxIcon } from './icons'
import { FilledIcon, PopIcon } from './FilledIcon'
import { TabBar } from './TabBar'
import { DayDetail } from './DayDetail'
import { markAppReady } from './appReady'
import { SolaraMark } from './SolaraLogo'
import { ConditionsTiles, DesktopHome, HourList } from './DesktopHome'
import { SmartCards, useSmartData, type ExtraSheet } from './SmartCards'
import { SiteAbout } from './SiteAbout'
import { Horizon, seasonFor } from './special/Horizon'
import { useUrban } from './special/urban'
import { ToolBar } from './QuickTools'
import { Frost, GlassDrops } from './special/Feel'
import { MomentCard, dismissMoment, useMoment } from './special/Moments'
import { goldenHourNote, localParts, seasonEventToday, sunPhaseAt } from './special/sunPhase'
import { holidayAt } from './special/holidays'
import { AlmanacBody, ExtrasBody, ModelsBody, ShareBody, TripBody } from './ExtraSheets'
import { useExtras, readExtras } from './insights/extras'
import { planExtraNotifications } from './insights/notify'
import { playAmbience, stopAmbience } from './insights/ambience'
import { shareSky } from './insights/shareCard'
import { syncPrecipActivity } from './insights/liveActivity'
import { isNativeApp, lightHaptic } from '../lib/native'
import { useThreatProximity } from '../hooks/useThreatProximity'
import { useRainWatch } from '../hooks/useRainWatch'
import { useHomeAlerts } from '../hooks/useHomeAlerts'
import { sameExactPlace } from '../hooks/useWeather'
import './solara-home.css'
import './solara-smart.css'

const t = (c: number, u: Units) => Math.round(convertTemp(c, u))

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const compass = (deg: number) => COMPASS[Math.round(((deg % 360) + 360) / 45) % 8]

function minutesAgo(ts: number | null) {
  if (!ts) return null
  const m = Math.round((Date.now() - ts) / 60000)
  if (m < 1) return 'Updated just now'
  if (m < 60) return `Updated ${m} min ago`
  return `Updated ${Math.round(m / 60)} h ago`
}

interface DayRow {
  key: string
  label: string
  date: string
  code: number
  nightCode: number
  hi: number
  lo: number
  pop: number
}

/** Most common hourly code overnight (6 PM – 6 AM); ties go to the more severe code. */
function nightCodeFor(w: WeatherData, day: string, next: string | undefined, fallback: number): number {
  const counts = new Map<number, number>()
  w.hourly.time.forEach((iso, i) => {
    const d = iso.slice(0, 10)
    const hr = Number(iso.slice(11, 13))
    if ((d === day && hr >= 18) || (next && d === next && hr < 6)) {
      const c = w.hourly.weather_code[i]
      counts.set(c, (counts.get(c) ?? 0) + 1)
    }
  })
  let best = fallback
  let bestN = 0
  for (const [c, n] of counts) {
    if (n > bestN || (n === bestN && c > best)) {
      best = c
      bestN = n
    }
  }
  return best
}

function buildDays(w: WeatherData): DayRow[] {
  const d = w.daily
  return d.time.map((iso, i) => {
    const noon = new Date(`${iso.slice(0, 10)}T12:00:00`)
    return {
      key: iso,
      label: i === 0 ? 'Today' : noon.toLocaleDateString(undefined, { weekday: 'short' }),
      date: noon.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      code: d.weather_code[i],
      nightCode: nightCodeFor(w, iso.slice(0, 10), d.time[i + 1]?.slice(0, 10), d.weather_code[i]),
      hi: d.temperature_2m_max[i],
      lo: d.temperature_2m_min[i],
      pop: d.precipitation_probability_max?.[i] ?? 0,
    }
  })
}

function nextSunEvent(w: WeatherData): { label: string; time: string } | null {
  const now = Date.now()
  const d = w.daily
  for (let i = 0; i < Math.min(2, d.time.length); i++) {
    for (const [label, arr] of [
      ['Sunrise', d.sunrise],
      ['Sunset', d.sunset],
    ] as const) {
      const iso = arr?.[i]
      if (!iso) continue
      if (parseWeatherLocal(iso, w.timezone) > now) return { label, time: formatTime(iso, w.timezone) }
    }
  }
  return null
}

/* ---------- Forecast rows ---------- */

function DayList({
  rows,
  units,
  onPick,
}: {
  rows: DayRow[]
  units: Units
  onPick: (r: DayRow) => void
}) {
  return (
    <>
      {rows.map((r) => (
        <button
          key={r.key}
          type="button"
          className="sx-day"
          onClick={() => onPick(r)}
          aria-label={`${r.label} ${r.date}: ${shortLabel(r.code)}, high ${t(r.hi, units)}°. Night ${shortLabel(r.nightCode).toLowerCase()}, low ${t(r.lo, units)}°. ${Math.round(r.pop)}% chance of precipitation. Tap to preview the sky.`}
        >
          <span className="sx-day-when">
            <span className="sx-day-name">{r.label}</span>
            <span className="sx-day-date">{r.date}</span>
          </span>
          <span className="sx-day-temp">
            <FilledIcon code={r.code} />
            <span>{t(r.hi, units)}°</span>
          </span>
          <span className="sx-day-temp">
            <FilledIcon code={r.nightCode} night />
            <span>{t(r.lo, units)}°</span>
          </span>
          <span className="sx-day-pop">
            <PopIcon />
            {Math.round(r.pop)}%
          </span>
        </button>
      ))}
    </>
  )
}

/* ---------- Bottom sheet ---------- */

function Sheet({
  title,
  onClose,
  children,
  top = false,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
  /** Drop down from the top (search), so the keyboard never covers the results */
  top?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className={`sx-sheet-wrap${top ? ' is-top' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="sx-sheet-scrim" aria-label="Close" onClick={onClose} />
      <div className="sx-sheet">
        <div className="sx-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="sx-round" aria-label={`Close ${title}`} onClick={onClose}>
            <Icon.close />
          </button>
        </div>
        <div className="sx-sheet-body">{children}</div>
      </div>
    </div>
  )
}

/* ---------- Search ---------- */

function SearchSheet({
  onClose,
  onPick,
  onLocate,
  geoLoading,
  favorites,
  home,
}: {
  onClose: () => void
  onPick: (l: LocationResult) => void
  onLocate: () => void
  geoLoading: boolean
  favorites: LocationResult[]
  home: LocationResult | null
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<LocationResult[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const req = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => inputRef.current?.focus(), [])
  useEffect(() => {
    if (!q.trim()) {
      setResults([])
      return
    }
    const id = ++req.current
    const timer = window.setTimeout(async () => {
      setBusy(true)
      setFailed(false)
      try {
        const r = await searchLocations(q)
        if (id === req.current) setResults(r)
      } catch {
        if (id === req.current) setFailed(true)
      } finally {
        if (id === req.current) setBusy(false)
      }
    }, 280)
    return () => window.clearTimeout(timer)
  }, [q])

  const saved = [...(home ? [home] : []), ...favorites.filter((f) => f.id !== home?.id)]

  return (
    <Sheet title="Change location" onClose={onClose} top>
      <label className="sx-field">
        <Icon.search size={18} />
        <span className="sx-sr">Search for a city</span>
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search a city or town"
          autoComplete="off"
          enterKeyHint="search"
        />
      </label>
      <button type="button" className="sx-row" onClick={onLocate} disabled={geoLoading}>
        <Icon.locate />
        <span>{geoLoading ? 'Finding you…' : 'Use my current location'}</span>
      </button>
      {busy && <p className="sx-muted">Searching…</p>}
      {failed && <p className="sx-muted">Search didn’t work. Check your connection and try again.</p>}
      {results.map((r) => (
        <button key={`${r.id}-${r.latitude}`} type="button" className="sx-row" onClick={() => onPick(r)}>
          <Icon.pin />
          <span>{formatLocationLabel(r)}</span>
        </button>
      ))}
      {!q.trim() && saved.length > 0 && (
        <>
          <p className="sx-label">Saved places</p>
          {saved.map((r) => (
            <button key={`s-${r.id}-${r.latitude}`} type="button" className="sx-row" onClick={() => onPick(r)}>
              <Icon.pin />
              <span>{formatLocationLabel(r)}</span>
            </button>
          ))}
        </>
      )}
    </Sheet>
  )
}

/* ---------- Saved places ---------- */

function samePlace(a: LocationResult | null | undefined, b: LocationResult | null | undefined): boolean {
  if (!a || !b) return false
  return Math.abs(a.latitude - b.latitude) < 0.01 && Math.abs(a.longitude - b.longitude) < 0.01
}

function PlacesSheet({
  onClose,
  current,
  home,
  favorites,
  isSaved,
  onToggle,
  onPick,
  onSearch,
  onLocate,
  follow,
  onFollow,
  geoLoading,
  onSetHome,
}: {
  onSetHome: (l: LocationResult | null) => void
  onLocate: () => void
  follow: boolean
  onFollow: (on: boolean) => void
  geoLoading: boolean
  onClose: () => void
  current: LocationResult | null
  home: LocationResult | null
  favorites: LocationResult[]
  isSaved: boolean
  onToggle: (l: LocationResult) => void
  onPick: (l: LocationResult) => void
  onSearch: () => void
}) {
  const currentIsHome = samePlace(current, home)
  const list = favorites.filter((f) => !samePlace(f, home))
  return (
    <Sheet title="Saved places" onClose={onClose}>
      <p className="sx-label">My location</p>
      <button type="button" className={`sx-row${current?.gps ? ' is-current' : ''}`} onClick={onLocate} disabled={geoLoading}>
        <Icon.arrow />
        <span className="sx-row-main">
          {geoLoading ? 'Finding you…' : current?.gps ? formatLocationLabel(current) : 'Show weather where I am'}
        </span>
        {current?.gps && !geoLoading && <span className="sx-tag">Showing</span>}
      </button>
      <label className="sx-switch-row">
        <span>
          Follow my location
          <small>Opens to where you are and updates as you move</small>
        </span>
        <input type="checkbox" role="switch" checked={follow} onChange={(e) => onFollow(e.target.checked)} />
        <span className="sx-switch" aria-hidden="true" />
      </label>
      {current && !currentIsHome && !current.gps && (
        <button type="button" className={`sx-save${isSaved ? ' is-saved' : ''}`} onClick={() => onToggle(current)}>
          <Icon.star filled={isSaved} />
          <span>
            {isSaved ? (
              <>
                <strong>{current.name}</strong> is saved · tap to remove
              </>
            ) : (
              <>
                Save <strong>{current.name}</strong>
              </>
            )}
          </span>
        </button>
      )}
      {current && !currentIsHome && (
        <button type="button" className="sx-row" onClick={() => onSetHome({ ...current, name: current.name.replace(/\s*\(Home\)$/, ''), gps: undefined })}>
          <Icon.pin />
          <span className="sx-row-main">
            Set {current.name.replace(/\s*\(Home\)$/, '')} as home
            <small className="sx-row-sub">Used for home alerts and the morning note</small>
          </span>
        </button>
      )}
      {home && (
        <>
          <p className="sx-label">Home</p>
          <button type="button" className={`sx-row${currentIsHome ? ' is-current' : ''}`} onClick={() => onPick(home)}>
            <Icon.pin />
            <span className="sx-row-main">{formatLocationLabel(home)}</span>
            {currentIsHome && <span className="sx-tag">Showing</span>}
          </button>
        </>
      )}
      <p className="sx-label">Saved</p>
      {list.length === 0 ? (
        <p className="sx-muted">No saved places yet. Search for a place, then tap the star to keep it here.</p>
      ) : (
        list.map((f) => {
          const showing = samePlace(f, current)
          return (
            <div key={`${f.id}-${f.latitude}`} className={`sx-place-row${showing ? ' is-current' : ''}`}>
              <button type="button" className="sx-row" onClick={() => onPick(f)}>
                <Icon.pin />
                <span className="sx-row-main">{formatLocationLabel(f)}</span>
                {showing && <span className="sx-tag">Showing</span>}
              </button>
              <button type="button" className="sx-round" aria-label={`Remove ${f.name} from saved places`} onClick={() => onToggle(f)}>
                <Icon.star filled />
              </button>
            </div>
          )
        })
      )}
      <button type="button" className="sx-row sx-row-add" onClick={onSearch}>
        <Icon.search size={18} />
        <span>Find a place to save</span>
      </button>
    </Sheet>
  )
}

/* ---------- Page ---------- */

type SheetKind = null | 'days' | 'search' | 'alerts' | 'hours' | 'day' | 'places' | ExtraSheet

export function HomePage() {
  const w = useWeather()
  const { weather, location, air, units } = w
  const routerLoc = useLocation()
  const nav = useNavigate()
  const [sheet, setSheet] = useState<SheetKind>(
    () => ((routerLoc.state as { sheet?: SheetKind } | null)?.sheet ?? null),
  )
  // Clear the one-shot request so a refresh doesn't reopen it
  useEffect(() => {
    if ((routerLoc.state as { sheet?: SheetKind } | null)?.sheet) nav('.', { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [preview, setPreview] = useState<{ scene: SceneKey; label: string } | null>(null)
  const [, tick] = useState(0)

  // Keep "Updated x min ago" fresh
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const refresh = w.refresh
  const pull = usePullToRefresh(
    useCallback(async () => {
      await Promise.resolve(refresh())
    }, [refresh]),
    sheet === null,
  )

  const activeAlerts: WeatherAlert[] = useMemo(() => filterActiveAlerts(w.alerts), [w.alerts])

  const view = useMemo(() => {
    if (!weather?.current) return null
    const c = weather.current
    const code = effectiveWeatherCode(c.weather_code, { air, humidity: c.relative_humidity_2m })
    const isDay = c.is_day === 1
    const days = buildDays(weather)

    const now = Date.now()
    const h = weather.hourly
    let start = h.time.findIndex((iso) => parseWeatherLocal(iso, weather.timezone) > now - 3600_000)
    if (start < 0) start = 0
    const hours = h.time.slice(start, start + 24).map((iso, i) => ({
      key: iso,
      label: i === 0 ? 'Now' : formatHour(iso, weather.timezone),
      code: h.weather_code[start + i],
      isDay: h.is_day?.[start + i] === 1,
      temp: i === 0 ? c.temperature_2m : h.temperature_2m[start + i],
      pop: h.precipitation_probability?.[start + i] ?? 0,
    }))

    let wet: { title: string; detail: string } | null = null
    try {
      wet = willIGetWet(weather, units)
    } catch {
      wet = null
    }

    return {
      code,
      isDay,
      scene: activeAlerts.some(isSevereWarning) ? ('severe' as SceneKey) : withWind(sceneFor(code, isDay), c.wind_speed_10m, c.wind_gusts_10m),
      label: getWeatherInfo(code, isDay).label,
      temp: c.temperature_2m,
      feels: c.apparent_temperature,
      hi: days[0]?.hi ?? c.temperature_2m,
      lo: days[0]?.lo ?? c.temperature_2m,
      wind: formatSpeed(c.wind_speed_10m, units),
      windDir: compass(c.wind_direction_10m),
      gust: c.wind_gusts_10m,
      aqi: air?.current?.us_aqi ?? null,
      sun: nextSunEvent(weather),
      days,
      hours,
      wet,
    }
  }, [weather, air, units, activeAlerts])

  // Tapping a day opens its details and paints that day's sky behind them
  const [dayIdx, setDayIdx] = useState<number | null>(null)
  const pickDay = (r: DayRow, i: number) => {
    setDayIdx(i)
    setSheet('day')
    if (i === 0) setPreview(null)
    else setPreview({ scene: sceneFor(r.code, true), label: r.label })
  }
  const closeDay = () => {
    setSheet(null)
    setDayIdx(null)
    setPreview(null)
  }

  // Drop the preview when the place changes
  useEffect(() => setPreview(null), [location?.latitude, location?.longitude])

  // Tell the launch animation the first screen can be shown: weather is in,
  // or there's nothing to wait for (an error, or no place chosen yet).
  const nothingToWait = !location && !w.loading && !w.geoLoading
  useEffect(() => {
    if (view || w.error || nothingToWait) markAppReady()
  }, [view, w.error, nothingToWait])

  // Sky time machine: slide through the next 24 hours and the whole sky follows
  const [scrub, setScrub] = useState(0)
  useEffect(() => setScrub(0), [location?.latitude, location?.longitude])
  const scrubHour = view && scrub > 0 ? view.hours[scrub] : null
  const scrubScene = scrubHour ? sceneFor(scrubHour.code, scrubHour.isDay) : null
  const hoursRowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = hoursRowRef.current
    const cell = row?.children[scrub] as HTMLElement | undefined
    if (row && cell && scrub > 0) row.scrollTo({ left: cell.offsetLeft - row.clientWidth / 2 + cell.clientWidth / 2, behavior: 'smooth' })
  }, [scrub])

  const scene: SceneKey = preview?.scene ?? scrubScene ?? view?.scene ?? 'cloudy'

  // ---- Special touches: real-sun sky, weather you can feel, horizon, surprises ----
  const [fx] = useExtras()
  const nowMs = Date.now()
  const skyMs = scrubHour && weather ? parseWeatherLocal(scrubHour.key, weather.timezone) : nowMs
  const phase = weather && view && !preview ? sunPhaseAt(weather, skyMs, scrubHour ? scrubHour.isDay : view.isDay) : 'day'
  const shownTemp = scrubHour ? scrubHour.temp : (view?.temp ?? 10)
  const feelsNow = view?.feels ?? shownTemp
  const effectsOn = fx.skyEffects && !preview
  const heat = effectsOn && (shownTemp >= 30 || (!scrubHour && feelsNow >= 32))
  const frost = effectsOn && !scrubHour && feelsNow <= -20 ? 0.45 + Math.min(0.55, (-20 - feelsNow) / 25) : 0
  const wetGlass = effectsOn && (scene === 'rain' || scene === 'heavyrain' || scene === 'storm' || scene === 'severe')
  const holiday = weather && view && !preview ? holidayAt(weather, nowMs, location?.country_code, phase === 'night' || phase === 'dusk') : null
  const seasonEvent = weather ? seasonEventToday(weather, nowMs) : null
  const golden = weather && view && view.code <= 2 && !scrubHour ? goldenHourNote(weather, nowMs) : null
  const season = weather ? seasonFor(weather.latitude, localParts(nowMs, weather.timezone).m, shownTemp) : 'summer'

  // Severe-weather alerts in the background (were only running on the old dashboard)
  const alertsOn = Boolean(w.notifyAlerts || w.severeMode)
  useThreatProximity(location?.latitude, location?.longitude, {
    enabled: Boolean(location && (w.severeMode || w.stormMode || w.notifyAlerts)),
    maxKm: 60,
  })
  useRainWatch(w.favorites, w.notifyAlerts, location ?? null, w.homeLocation, w.workLocation)
  useHomeAlerts({
    home: w.homeLocation,
    weather: weather ?? null,
    units,
    enabled: Boolean(w.homeLocation && alertsOn),
    homeWeather: sameExactPlace(location, w.homeLocation) ? (weather ?? null) : null,
    quietHours: { quietHoursEnabled: w.quietHoursEnabled, quietStart: w.quietStart, quietEnd: w.quietEnd },
  })

  // Extras: insights data, notifications, sounds, haptics, Lock Screen countdown
  const smart = useSmartData(weather ?? null, location ?? null, units)
  const auroraLevel: 'none' | 'faint' | 'bright' =
    !effectsOn || !smart.aurora ? 'none' : smart.aurora.level === 'great' || smart.aurora.level === 'good' ? 'bright' : smart.aurora.level === 'possible' ? 'faint' : 'none'
  const urban = useUrban(location)
  const moment = useMoment(weather ?? null, location ?? null, (c) => `${t(c, units)}°`, (cm) => formatSnow(cm, units))
  const [momentHidden, setMomentHidden] = useState<string | null>(null)
  const extras = fx
  const native = isNativeApp()
  const fmtT = useCallback((c: number) => `${t(c, units)}°`, [units])
  useEffect(() => {
    if (!weather || !location) return
    void planExtraNotifications({ w: weather, loc: location, extras: readExtras(), fmt: fmtT, aurora: smart.aurora })
    if (extras.liveActivity) void syncPrecipActivity(weather, location, units)
  }, [weather, location, smart.aurora, extras.morningNote, extras.plugAlerts, extras.auroraAlerts, extras.goldenHour, extras.liveActivity, fmtT, units])
  useEffect(() => {
    if (!extras.sounds) return
    playAmbience(scene)
    // Browsers only allow sound after a tap: resume on the first one
    const resume = () => playAmbience(scene)
    window.addEventListener('pointerdown', resume, { once: true })
    return () => window.removeEventListener('pointerdown', resume)
  }, [extras.sounds, scene])
  useEffect(() => () => stopAmbience(), [])
  useEffect(() => {
    if (!native || !extras.thunderHaptics) return
    const on = () => window.setTimeout(() => void lightHaptic(), 120)
    window.addEventListener('sx-lightning', on)
    return () => window.removeEventListener('sx-lightning', on)
  }, [native, extras.thunderHaptics])

  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [shareBusy, setShareBusy] = useState(false)
  const openExtra = async (s: ExtraSheet) => {
    if (s !== 'share') {
      setSheet(s)
      return
    }
    if (!view || !location) return
    setShareBusy(true)
    try {
      const r = await shareSky({
        scene,
        place: location.name,
        temp: `${t(scrubHour ? scrubHour.temp : view.temp, units)}°`,
        label: scrubHour ? `${getWeatherInfo(scrubHour.code, scrubHour.isDay).label} at ${scrubHour.label}` : view.label,
        hiLo: `H ${t(view.hi, units)}°  ·  L ${t(view.lo, units)}°`,
        line: view.wet ? `${view.wet.title.replace(/[.!]$/, '')}.${view.wet.detail ? ` ${view.wet.detail}` : ''}` : undefined,
      })
      if (!r.shared && r.url) {
        setShareUrl(r.url)
        setSheet('share')
      }
    } finally {
      setShareBusy(false)
    }
  }
  const shareMoment = async (title: string, detail: string) => {
    if (!view || !location) return
    setShareBusy(true)
    try {
      const r = await shareSky({
        scene,
        place: location.name,
        temp: `${t(view.temp, units)}°`,
        label: view.label,
        hiLo: `H ${t(view.hi, units)}°  ·  L ${t(view.lo, units)}°`,
        badge: title,
        line: detail,
      })
      if (!r.shared && r.url) {
        setShareUrl(r.url)
        setSheet('share')
      }
    } finally {
      setShareBusy(false)
    }
  }
  const placeName = location?.name ?? 'Solara'
  const updated = minutesAgo(w.updatedAt)

  return (
    <div className="sx">
      <SkyBackground
        scene={scene}
        phase={phase}
        aurora={auroraLevel}
        heat={heat}
        holiday={effectsOn ? holiday?.id : null}
        sleigh={effectsOn && Boolean(holiday?.sleigh)}
        halo={Boolean(seasonEvent) && !preview}
        south={(weather?.latitude ?? 1) < 0}
      />
      {frost > 0 && <Frost strength={frost} />}
      {wetGlass && <GlassDrops heavy={scene !== 'rain'} />}

      {(pull.pulling || pull.refreshing) && (
        <div className="sx-ptr" style={{ transform: `translate(-50%, ${pull.refreshing ? 12 : Math.max(0, pull.distance - 24)}px)` }}>
          {pull.refreshing ? 'Refreshing…' : pull.progress >= 1 ? 'Release to refresh' : 'Pull to refresh'}
        </div>
      )}

      <main className="sx-main" aria-busy={w.loading || w.refreshing ? true : undefined}>
        <header className="sx-top">
          <div>
            <h1 className={`sx-place${location?.gps ? ' is-gps' : ''}`}>
              {location?.gps ? <Icon.arrow size={16} /> : <Icon.pin />}
              {placeName}
            </h1>
            <button type="button" className="sx-updated" onClick={() => void refresh()}>
              {w.offline ? 'Offline · showing saved data' : w.refreshing ? 'Refreshing…' : updated ?? ' '}
            </button>
          </div>
          <div className="sx-top-actions">
            <button type="button" className="sx-round sx-glass" aria-label="Saved places" onClick={() => setSheet('places')}>
              <Icon.places />
            </button>
            <button type="button" className="sx-round sx-glass" aria-label="Change location" onClick={() => setSheet('search')}>
              <Icon.search />
            </button>
          </div>
        </header>

        {view && <ToolBar className="sx-desk" onOpen={(s) => void openExtra(s)} />}

        {!view && (
          <section className="sx-empty">
            <SolaraMark size={96} label="Solara" />
            {w.error ? (
              <>
                <p>{w.error}</p>
                <div className="sx-empty-actions">
                  <button type="button" className="sx-pill" onClick={() => { w.clearError(); void refresh() }}>
                    Try again
                  </button>
                  <button type="button" className="sx-pill" onClick={() => setSheet('search')}>
                    Search a place
                  </button>
                </div>
              </>
            ) : location || w.loading || w.geoLoading ? (
              <p>Getting your weather…</p>
            ) : (
              <>
                <p>Where are you? Share your location or search for a city.</p>
                <div className="sx-empty-actions">
                  <button type="button" className="sx-pill" onClick={w.requestMyLocation}>
                    Use my location
                  </button>
                  <button type="button" className="sx-pill" onClick={() => setSheet('search')}>
                    Search
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {view && (
          <>
            {preview && (
              <button type="button" className="sx-preview sx-glass" onClick={() => setPreview(null)}>
                Previewing {preview.label}’s sky · <strong>Back to now</strong>
              </button>
            )}

            {weather && (
              <div className="sx-desk">
                <DesktopHome
                  w={weather}
                  units={units}
                  code={view.code}
                  isDay={view.isDay}
                  label={view.label}
                  hi={view.hi}
                  lo={view.lo}
                  headsUp={
                    activeAlerts.length > 0
                      ? { text: `${activeAlerts[0].event}${activeAlerts.length > 1 ? ` and ${activeAlerts.length - 1} more` : ''} · tap for details`, alert: true }
                      : view.wet
                        ? { text: `${view.wet.title}${view.wet.detail ? ` · ${view.wet.detail}` : ''}`, alert: false }
                        : null
                  }
                  onHeadsUp={() => setSheet('alerts')}
                  onFullHours={() => setSheet('hours')}
                />
              </div>
            )}

            <section className="sx-hero sx-mob" aria-label="Current conditions">
              <BigTemp className="sx-temp" celsius={scrubHour ? scrubHour.temp : view.temp} coloured={fx.tempColour}>
                {t(scrubHour ? scrubHour.temp : view.temp, units)}°
              </BigTemp>
              <div className="sx-cond">
                {scrubHour ? `${getWeatherInfo(scrubHour.code, scrubHour.isDay).label} at ${scrubHour.label}` : view.label}
              </div>
              <div className="sx-hilo">
                {scrubHour ? (
                  <button type="button" className="sx-scrub-back" onClick={() => setScrub(0)}>
                    Back to now
                  </button>
                ) : (
                  <>H {t(view.hi, units)}° · L {t(view.lo, units)}° · Feels like {t(view.feels, units)}°</>
                )}
              </div>
            </section>

            {(golden || seasonEvent || holiday?.chip) && (
              <div className="sx-skychips" aria-label="Today in the sky">
                {holiday?.chip && (
                  <span className={`sx-skychip ${holiday.id === 'newyear' ? 'is-party' : `is-hol-${holiday.id}`}`}>
                    <span className="sx-skychip-i" aria-hidden="true">{holiday.chip.icon}</span>
                    {holiday.chip.text}
                  </span>
                )}
                {seasonEvent && (
                  <span className="sx-skychip is-season">
                    <span className="sx-skychip-i" aria-hidden="true">{seasonEvent.kind.endsWith('solstice') ? '☀︎' : '◐'}</span>
                    {seasonEvent.text}
                  </span>
                )}
                {golden && (
                  <span className="sx-skychip is-golden">
                    <span className="sx-skychip-i" aria-hidden="true">◒</span>
                    {golden.text}
                  </span>
                )}
              </div>
            )}

            {weather && fx.skyEffects && (
              <Horizon
                lat={weather.latitude}
                lon={weather.longitude}
                season={season}
                phase={preview ? 'day' : phase}
                heat={heat}
                urban={urban}
                holiday={effectsOn ? holiday?.id : null}
                fireworks={effectsOn ? holiday?.fireworks : null}
                big={Boolean(holiday?.big)}
              />
            )}

            <ToolBar className="sx-mob" onOpen={(s) => void openExtra(s)} />

            {activeAlerts.length > 0 ? (
              <button type="button" className="sx-card sx-glass sx-alert sx-mob" onClick={() => setSheet('alerts')}>
                <Icon.warn />
                <span>
                  <strong>{activeAlerts[0].event}</strong>
                  {activeAlerts.length > 1 ? ` and ${activeAlerts.length - 1} more` : ''}. Tap for details.
                </span>
              </button>
            ) : view.wet ? (
              <div className="sx-card sx-glass sx-tip sx-mob">
                <Icon.sparkle />
                <p>
                  <strong>{view.wet.title}</strong>
                  {view.wet.detail ? ` ${view.wet.detail}` : ''}
                </p>
              </div>
            ) : null}

            <section className="sx-card sx-glass sx-hours sx-mob" aria-label="Next 24 hours">
              <div className="sx-hours-row" ref={hoursRowRef}>
                {view.hours.map((h, hi) => (
                  <div key={h.key} className={`sx-hour${hi === scrub && scrub > 0 ? ' is-scrub' : ''}`} onClick={() => setScrub(hi)}>
                    <span className="sx-hour-t">{h.label}</span>
                    <WxIcon code={h.code} isDay={h.isDay} />
                    <span className="sx-hour-pop">{h.pop >= 30 ? `${Math.round(h.pop)}%` : ' '}</span>
                    <span className="sx-hour-temp">{t(h.temp, units)}°</span>
                  </div>
                ))}
              </div>
              <label className="sx-scrub">
                <span className="sx-scrub-hint">{scrub > 0 ? `Sky at ${view.hours[scrub].label}` : 'Slide to watch the sky change'}</span>
                <input
                  type="range"
                  min={0}
                  max={view.hours.length - 1}
                  step={1}
                  value={scrub}
                  onChange={(e) => setScrub(Number(e.target.value))}
                  aria-label="Preview the sky over the next 24 hours"
                  aria-valuetext={scrub > 0 ? view.hours[scrub].label : 'Now'}
                />
              </label>
            </section>

            {weather && (
              <div className="sx-mob sx-conds-wrap">
                <ConditionsTiles w={weather} units={units} aqi={view.aqi} className="sx-conds" />
              </div>
            )}

            {moment && momentHidden !== moment.key && (
              <MomentCard
                moment={moment}
                busy={shareBusy}
                onShare={() => void shareMoment(moment.title, moment.detail)}
                onClose={() => {
                  dismissMoment(moment.key)
                  setMomentHidden(moment.key)
                }}
              />
            )}

            {weather && <SmartCards w={weather} units={units} data={smart} onOpen={(s) => void openExtra(s)} />}

            <section className="sx-card sx-glass sx-days" aria-label={`${view.days.length}-day forecast`}>
              <div className="sx-days-head">
                <span className="sx-label">{view.days.length}-day forecast</span>
              </div>
              <DayList rows={view.days} units={units} onPick={(r) => pickDay(r, view.days.indexOf(r))} />
            </section>


            {/* Wide screens: the full forecast sits beside everything else */}
            <section className="sx-card sx-glass sx-days-full" aria-label={`${view.days.length}-day forecast`}>
              <div className="sx-days-head">
                <span className="sx-label">{view.days.length}-day forecast</span>
              </div>
              <div className="sx-daygrid">
                <DayList rows={view.days} units={units} onPick={(r) => pickDay(r, view.days.indexOf(r))} />
              </div>
            </section>
          </>
        )}
        <SiteAbout />
      </main>

      {view && w.error ? (
        <div className="sx-toast sx-glass is-error" role="alert">
          <span>Couldn’t load that place right now. Try again in a moment.</span>
          <button type="button" className="sx-toast-btn" onClick={w.clearError}>
            OK
          </button>
        </div>
      ) : w.cloudStatus ? (
        <div className="sx-toast sx-glass" role="status">
          <span>{w.cloudStatus}</span>
        </div>
      ) : null}

      <TabBar active="today" alertCount={activeAlerts.length} onSheet={setSheet} />

      {sheet === 'days' && view && (
        <Sheet title={`${view.days.length}-day forecast`} onClose={() => setSheet(null)}>
          <DayList rows={view.days} units={units} onPick={(r) => pickDay(r, view.days.indexOf(r))} />
        </Sheet>
      )}

      {sheet === 'day' && weather && view && dayIdx != null && view.days[dayIdx] && (
        <Sheet
          title={dayIdx === 0 ? `Today · ${view.days[dayIdx].date}` : `${new Date(`${view.days[dayIdx].key.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' })} · ${view.days[dayIdx].date}`}
          onClose={closeDay}
        >
          <DayDetail w={weather} index={dayIdx} units={units} modelDays={smart.modelDays} />
        </Sheet>
      )}

      {sheet === 'hours' && weather && (
        <Sheet title="Next 72 hours" onClose={() => setSheet(null)}>
          <HourList w={weather} units={units} />
        </Sheet>
      )}

      {sheet === 'models' && (
        <Sheet title="How sure is the forecast?" onClose={() => setSheet(null)}>
          <ModelsBody confidence={smart.confidence} modelDays={smart.modelDays} units={units} />
        </Sheet>
      )}
      {sheet === 'almanac' && location && (
        <Sheet title="Almanac" onClose={() => setSheet(null)}>
          <AlmanacBody loc={location} units={units} score={smart.score} />
        </Sheet>
      )}
      {sheet === 'extras' && (
        <Sheet title="Personalize" onClose={() => setSheet(null)}>
          <ExtrasBody scene={scene} native={native} units={units} onUnits={w.setUnits} />
        </Sheet>
      )}
      {sheet === 'trip' && (
        <Sheet title="Drive check" onClose={() => setSheet(null)} top>
          <TripBody from={location ?? null} units={units} />
        </Sheet>
      )}
      {sheet === 'share' && (
        <Sheet
          title="Share today’s sky"
          onClose={() => {
            setSheet(null)
            if (shareUrl) URL.revokeObjectURL(shareUrl)
            setShareUrl(null)
          }}
        >
          <ShareBody url={shareUrl} busy={shareBusy} />
        </Sheet>
      )}

      {sheet === 'places' && (
        <PlacesSheet
          onClose={() => setSheet(null)}
          current={location ?? null}
          home={w.homeLocation}
          favorites={w.favorites}
          isSaved={w.isFavorite(location ?? null)}
          onToggle={(l) => w.toggleFavorite(l)}
          onPick={(l) => {
            setSheet(null)
            void w.loadForLocation(l)
          }}
          onSearch={() => setSheet('search')}
          onLocate={() => {
            setSheet(null)
            w.requestMyLocation()
          }}
          follow={w.followGps}
          onSetHome={(l) => w.setHomeLocation(l)}
          onFollow={(on) => {
            if (on) setSheet(null)
            w.setFollowGps(on)
          }}
          geoLoading={w.geoLoading}
        />
      )}

      {sheet === 'search' && (
        <SearchSheet
          onClose={() => setSheet(null)}
          onPick={(l) => {
            setSheet(null)
            void w.loadForLocation(l)
          }}
          onLocate={() => {
            setSheet(null)
            w.requestMyLocation()
          }}
          geoLoading={w.geoLoading}
          favorites={w.favorites}
          home={w.homeLocation}
        />
      )}

      {sheet === 'alerts' && (
        <Sheet title="Alerts" onClose={() => setSheet(null)}>
          {activeAlerts.length === 0 ? (
            <p className="sx-muted">No active alerts for {placeName}.</p>
          ) : (
            activeAlerts.map((a) => (
              <details key={a.id} className="sx-alert-item">
                <summary>
                  <Icon.warn />
                  <span>
                    <strong>{a.event}</strong>
                    <small>{a.severity}{a.ends ? ` · until ${new Date(a.ends).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</small>
                  </span>
                </summary>
                {a.headline && <p>{a.headline}</p>}
                {a.description && <p className="sx-pre">{a.description}</p>}
                {a.instruction && <p className="sx-pre"><strong>What to do:</strong> {a.instruction}</p>}
              </details>
            ))
          )}
        </Sheet>
      )}
    </div>
  )
}
