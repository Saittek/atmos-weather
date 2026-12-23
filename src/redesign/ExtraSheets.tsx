import { useEffect, useRef, useState } from 'react'
import type { LocationResult } from '../api/types'
import { formatLocationLabel, searchLocations } from '../api/weather'
import type { Units } from '../utils/format'
import { Icon, WxIcon } from './icons'
import { ACTIVITIES } from './insights/activities'
import type { Confidence, ModelDay } from './insights/confidence'
import { useExtras, type Extras } from './insights/extras'
import { fetchAlmanac, type Almanac, type Scoreboard } from './insights/history'
import { askNotificationPermission } from './insights/notify'
import { playAmbience, stopAmbience } from './insights/ambience'
import { checkDrive, type TripResult } from './insights/trip'
import type { SceneKey } from './scene'

const tc = (c: number, units: Units) => Math.round(units === 'imperial' ? (c * 9) / 5 + 32 : c)
const deg = (c: number | null | undefined, units: Units) => (c == null ? '–' : `${tc(c, units)}°`)
const snowAmt = (cm: number, units: Units) => (units === 'imperial' ? `${(cm / 2.54).toFixed(cm >= 25 ? 0 : 1)} in` : `${cm >= 10 ? Math.round(cm) : cm.toFixed(1)} cm`)
const rainAmt = (mm: number, units: Units) => (units === 'imperial' ? `${(mm / 25.4).toFixed(2)} in` : `${mm >= 10 ? Math.round(mm) : mm.toFixed(1)} mm`)
const dateLabel = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/* ---------- Models ---------- */

export function ModelsBody({ confidence, modelDays, units }: { confidence: Confidence | null; modelDays: ModelDay[][] | null; units: Units }) {
  if (!modelDays) return <p className="sx-muted">Comparing forecast models…</p>
  const day = confidence?.dayIndex ?? 0
  return (
    <div className="sx-models">
      {confidence && (
        <div className={`sx-conf-big is-${confidence.level}`}>
          <strong>{confidence.headline}</strong>
          <span>{confidence.detail}</span>
        </div>
      )}
      <p className="sx-label">{day === 1 ? 'Tomorrow' : 'Today'}, four independent forecasts</p>
      <div className="sx-mtable" role="table">
        <div className="sx-mrow is-head" role="row">
          <span role="columnheader">Model</span>
          <span role="columnheader">High</span>
          <span role="columnheader">Low</span>
          <span role="columnheader">Precip</span>
        </div>
        {modelDays[day].map((m) => (
          <div key={m.model} className="sx-mrow" role="row">
            <span role="cell">{m.model}</span>
            <span role="cell">{deg(m.hi, units)}</span>
            <span role="cell">{deg(m.lo, units)}</span>
            <span role="cell">
              {(m.snow ?? 0) >= 0.2 ? snowAmt(m.snow ?? 0, units) : (m.precip ?? 0) >= 0.2 ? rainAmt(m.precip ?? 0, units) : 'Dry'}
            </span>
          </div>
        ))}
      </div>
      <p className="sx-muted">
        When the big weather models line up, the forecast is usually reliable. When they don't, plans may need a backup. Solara's own forecast for
        Canadian places comes from Environment Canada.
      </p>
    </div>
  )
}

/* ---------- Almanac + scoreboard ---------- */

export function AlmanacBody({ loc, units, score }: { loc: LocationResult; units: Units; score: Scoreboard | null }) {
  const [kind, setKind] = useState<'season' | 'year'>(() => (new Date().getMonth() === 11 ? 'year' : 'season'))
  const [data, setData] = useState<Almanac | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setData(null)
    setFailed(false)
    fetchAlmanac(loc.latitude, loc.longitude, kind)
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [loc.latitude, loc.longitude, kind])

  const stat = (k: string, v: string, s?: string) => (
    <div className="sx-stat">
      <span className="sx-label">{k}</span>
      <strong>{v}</strong>
      {s && <span className="sx-insight-d">{s}</span>}
    </div>
  )

  return (
    <div className="sx-almanac">
      <div className="sx-seg" role="tablist">
        <button type="button" role="tab" aria-selected={kind === 'season'} className={kind === 'season' ? 'on' : ''} onClick={() => setKind('season')}>
          This season
        </button>
        <button type="button" role="tab" aria-selected={kind === 'year'} className={kind === 'year' ? 'on' : ''} onClick={() => setKind('year')}>
          {new Date().getFullYear()} in weather
        </button>
      </div>
      {failed && <p className="sx-muted">Couldn’t load the history right now.</p>}
      {!data && !failed && <p className="sx-muted">Looking back…</p>}
      {data && (
        <>
          <p className="sx-almanac-title">
            {loc.name}, {data.label.toLowerCase()}
          </p>
          <div className="sx-stats">
            {data.coldest && stat('Coldest', deg(data.coldest.lo, units), dateLabel(data.coldest.date))}
            {data.warmest && stat('Warmest', deg(data.warmest.hi, units), dateLabel(data.warmest.date))}
            {stat('Snow total', snowAmt(data.snowTotal, units), data.snowiestDay ? `Most in a day: ${snowAmt(data.snowiestDay.snow, units)} on ${dateLabel(data.snowiestDay.date)}` : undefined)}
            {stat('First snow', data.firstSnow ? dateLabel(data.firstSnow) : 'Not yet', data.firstSnow ? '1 cm or more' : undefined)}
            {stat(units === 'imperial' ? 'Nights −4 °F or colder' : 'Nights −20° or colder', String(data.daysBelowMinus20))}
            {kind === 'year' ? stat(units === 'imperial' ? 'Days 86 °F or hotter' : 'Days 30° or hotter', String(data.daysAbove30)) : stat('Days below freezing in a row', String(data.freezeStreak), 'Highs below 0°, up to yesterday')}
            {stat('Rain and melted snow', rainAmt(data.precipTotal, units))}
            {stat('Days counted', String(data.days.length))}
          </div>
        </>
      )}

      <p className="sx-label">How accurate Solara has been here</p>
      {!score || score.days === 0 ? (
        <p className="sx-muted">Solara starts keeping score from today. Check back tomorrow to see how close the forecast came.</p>
      ) : (
        <div className="sx-stats">
          {score.yesterday &&
            stat('Yesterday’s high', deg(score.yesterday.actualHi, units), `Forecast said ${deg(score.yesterday.forecastHi, units)} (${score.yesterday.src})`)}
          {score.avgError != null &&
            stat('Average miss', `${(units === 'imperial' ? score.avgError * 1.8 : score.avgError).toFixed(1)}°`, `Highs and lows, a day ahead, over ${score.days} days`)}
          {score.within2 != null && stat(units === 'imperial' ? 'Highs within 4 °F' : 'Highs within 2°', `${Math.round(score.within2 * 100)}%`)}
          {score.bySource.length > 1 &&
            score.bySource.map((s) => stat(s.src, `${(units === 'imperial' ? s.avgError * 1.8 : s.avgError).toFixed(1)}° off`, `${s.days} days`))}
        </div>
      )}
    </div>
  )
}

/* ---------- Personalize ---------- */

function Toggle({ label, help, on, onChange }: { label: string; help: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="sx-switch-row">
      <span>
        {label}
        <small>{help}</small>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="sx-switch" aria-hidden="true" />
    </label>
  )
}

export function ExtrasBody({
  scene,
  native,
  units,
  onUnits,
}: {
  scene: SceneKey
  native: boolean
  units: Units
  onUnits: (u: Units) => void
}) {
  const [x, set] = useExtras()
  const [note, setNote] = useState<string | null>(null)
  const toggleNotify = async (key: keyof Extras, v: boolean) => {
    if (v) {
      const ok = await askNotificationPermission()
      if (!ok) {
        setNote('Notifications are off for Solara. Turn them on in Settings to get these.')
        return
      }
    }
    set({ [key]: v } as Partial<Extras>)
  }
  const pick = (id: string) => {
    const has = x.activities.includes(id)
    const next = has ? x.activities.filter((a) => a !== id) : [...x.activities, id].slice(-4)
    set({ activities: next })
  }
  return (
    <div className="sx-extras">
      <p className="sx-label">Temperature</p>
      <div className="sx-seg" role="group" aria-label="Temperature units">
        <button type="button" aria-pressed={units === 'metric'} onClick={() => onUnits('metric')}>
          Celsius °C
        </button>
        <button type="button" aria-pressed={units === 'imperial'} onClick={() => onUnits('imperial')}>
          Fahrenheit °F
        </button>
      </div>
      <p className="sx-muted sx-units-note">Wind and distances follow: km/h with °C, mph with °F.</p>

      <p className="sx-label">Best time to… (pick up to 4)</p>
      <div className="sx-chips">
        {ACTIVITIES.map((a) => (
          <button key={a.id} type="button" className={`sx-chip${x.activities.includes(a.id) ? ' on' : ''}`} aria-pressed={x.activities.includes(a.id)} onClick={() => pick(a.id)}>
            <span aria-hidden="true">{a.emoji}</span> {a.name}
          </button>
        ))}
      </div>

      <p className="sx-label">Notifications{native ? '' : ' (in the iPhone app)'}</p>
      <Toggle label="What to wear, 7 AM" help="One line each morning: the temperature and what to put on" on={x.morningNote} onChange={(v) => void toggleNotify('morningNote', v)} />
      <Toggle label="Plug-in reminder" help={`8 PM heads-up when it'll drop to ${units === 'imperial' ? '5°F' : '−15°'} or colder overnight`} on={x.plugAlerts} onChange={(v) => void toggleNotify('plugAlerts', v)} />
      <Toggle label="Northern lights" help="When there's a good chance and the sky is clear" on={x.auroraAlerts} onChange={(v) => void toggleNotify('auroraAlerts', v)} />
      <Toggle label="Golden hour" help="20 minutes before golden hour, when the sky looks clear" on={x.goldenHour} onChange={(v) => void toggleNotify('goldenHour', v)} />
      {native && <Toggle label="Snow & rain countdown" help="Lock Screen and Dynamic Island countdown when it's about to start" on={x.liveActivity} onChange={(v) => set({ liveActivity: v })} />}

      <p className="sx-label">Feel</p>
      <Toggle
        label="Colour the temperature"
        help="The big number turns icy blue when it's cold and gold to orange when it's warm, with frost below zero. Off: white"
        on={x.tempColour}
        onChange={(v) => set({ tempColour: v })}
      />
      <Toggle
        label="Sky effects"
        help="Frost and raindrops on the screen, heat shimmer, the horizon, northern lights, and small holiday touches like fireworks on New Year's"
        on={x.skyEffects}
        onChange={(v) => set({ skyEffects: v })}
      />
      <Toggle
        label="Sky sounds"
        help="Soft rain, wind and thunder that match the sky"
        on={x.sounds}
        onChange={(v) => {
          set({ sounds: v })
          if (v) playAmbience(scene)
          else stopAmbience()
        }}
      />
      {native && <Toggle label="Feel the thunder" help="A gentle tap when lightning flashes in a storm sky" on={x.thunderHaptics} onChange={(v) => set({ thunderHaptics: v })} />}
      {note && <p className="sx-muted">{note}</p>}
    </div>
  )
}

/* ---------- Drive check ---------- */

export function TripBody({ from, units }: { from: LocationResult | null; units: Units }) {
  const [start, setStart] = useState<LocationResult | null>(from)
  const [dest, setDest] = useState<LocationResult | null>(null)
  const [editing, setEditing] = useState<'from' | 'to' | null>('to')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<LocationResult[]>([])
  const [leave, setLeave] = useState(0)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<TripResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const req = useRef(0)

  useEffect(() => {
    if (!q.trim()) {
      setHits([])
      return
    }
    const id = ++req.current
    const tmr = window.setTimeout(() => {
      searchLocations(q)
        .then((r) => id === req.current && setHits(r))
        .catch(() => id === req.current && setHits([]))
    }, 250)
    return () => window.clearTimeout(tmr)
  }, [q])

  const departMs = (() => {
    if (leave >= 0) return Date.now() + leave * 3600_000
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(8, 0, 0, 0)
    return d.getTime()
  })()

  const run = async () => {
    if (!start || !dest) return
    setBusy(true)
    setErr(null)
    setRes(null)
    try {
      setRes(await checkDrive({ lat: start.latitude, lon: start.longitude }, { lat: dest.latitude, lon: dest.longitude }, departMs))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t check that drive')
    } finally {
      setBusy(false)
    }
  }

  const pickPlace = (l: LocationResult) => {
    if (editing === 'from') setStart(l)
    else setDest(l)
    setEditing(null)
    setQ('')
    setHits([])
    setRes(null)
  }

  const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

  return (
    <div className="sx-trip">
      <div className="sx-trip-ends">
        <button type="button" className={`sx-row${editing === 'from' ? ' is-current' : ''}`} onClick={() => setEditing('from')}>
          <span className="sx-trip-dot" />
          <span className="sx-row-main">{start ? formatLocationLabel(start) : 'Starting from…'}</span>
        </button>
        <button type="button" className={`sx-row${editing === 'to' ? ' is-current' : ''}`} onClick={() => setEditing('to')}>
          <span className="sx-trip-dot is-end" />
          <span className="sx-row-main">{dest ? formatLocationLabel(dest) : 'Where are you driving?'}</span>
        </button>
      </div>
      {editing && (
        <>
          <label className="sx-field">
            <Icon.search size={18} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={editing === 'from' ? 'Start (city or town)' : 'Destination (city or town)'}
              autoFocus
              enterKeyHint="search"
              aria-label={editing === 'from' ? 'Starting point' : 'Destination'}
            />
          </label>
          {hits.map((l) => (
            <button key={`${l.id}-${l.latitude}`} type="button" className="sx-row" onClick={() => pickPlace(l)}>
              <Icon.pin />
              <span className="sx-row-main">{formatLocationLabel(l)}</span>
            </button>
          ))}
        </>
      )}
      <p className="sx-label">Leaving</p>
      <div className="sx-chips">
        {[
          [0, 'Now'],
          [1, 'In 1 hour'],
          [3, 'In 3 hours'],
          [-1, 'Tomorrow 8 AM'],
        ].map(([v, l]) => (
          <button key={String(v)} type="button" className={`sx-chip${leave === v ? ' on' : ''}`} aria-pressed={leave === v} onClick={() => { setLeave(v as number); setRes(null) }}>
            {l}
          </button>
        ))}
      </div>
      <button type="button" className="sx-pill sx-trip-go" disabled={!start || !dest || busy} onClick={() => void run()}>
        {busy ? 'Checking the route…' : 'Check the drive'}
      </button>
      {err && <p className="sx-muted">{err}</p>}
      {res && (
        <>
          <div className={`sx-card sx-trip-sum is-${res.worst?.risk ?? 'ok'}`}>
            <strong>{res.summary}</strong>
            <span>
              {units === 'imperial' ? `${Math.round(res.km * 0.621)} mi` : `${Math.round(res.km)} km`} · about {Math.floor(res.minutes / 60)} h {Math.round(res.minutes % 60)} min
              {res.straightLine ? ' (estimated, no road route found)' : ''}
            </span>
          </div>
          <ol className="sx-trip-list">
            {res.points.map((p, i) => (
              <li key={i} className={`is-${p.risk}`}>
                <span className="sx-trip-time">{time(p.etaMs)}</span>
                <span className="sx-trip-km">{i === 0 ? 'Start' : i === res.points.length - 1 ? 'Arrive' : units === 'imperial' ? `mi ${Math.round(p.km * 0.621)}` : `km ${Math.round(p.km)}`}</span>
                <WxIcon code={p.code} isDay={new Date(p.etaMs).getHours() >= 8 && new Date(p.etaMs).getHours() < 17} />
                <span className="sx-trip-temp">{deg(p.temp, units)}</span>
                <span className="sx-trip-flags">
                  {p.flags.length ? p.flags.join(' · ') : `Wind ${units === 'imperial' ? `${Math.round(p.wind * 0.621)} mph` : `${Math.round(p.wind)} km/h`}`}
                </span>
              </li>
            ))}
          </ol>
          <p className="sx-muted">Check 511 or your province’s road report for closures before you go.</p>
        </>
      )}
    </div>
  )
}

/* ---------- Share ---------- */

export function ShareBody({ url, busy }: { url: string | null; busy: boolean }) {
  if (busy || !url) return <p className="sx-muted">Painting your sky…</p>
  return (
    <div className="sx-sharebody">
      <img src={url} alt="Today's sky card" />
      <p className="sx-muted">Press and hold the picture to save or share it.</p>
    </div>
  )
}
