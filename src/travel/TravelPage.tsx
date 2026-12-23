import { useEffect, useMemo, useRef, useState } from 'react'
import { searchLocations, formatLocationLabel } from '../api/weather'
import type { LocationResult } from '../api/types'
import { SkyBackground } from '../redesign/SkyBackground'
import { FilledIcon } from '../redesign/FilledIcon'
import { Icon } from '../redesign/icons'
import { TabBar } from '../redesign/TabBar'
import { sceneFor, type SceneKey } from '../redesign/scene'
import { RouteMap } from './RouteMap'
import { TimeDial, dayStart } from './TimeDial'
import {
  COND_COLOUR,
  COND_LABEL,
  DARK_COLOUR,
  bestDeparture,
  departures,
  fetchDrives,
  fetchSampleWeather,
  fmtClock,
  fmtDuration,
  loadRecent,
  nameSamples,
  planFor,
  samplePoints,
  saveRecent,
  type DriveRoute,
  type Place,
  type RecentTrip,
  type Sample,
  type TripPlan,
} from './trip'
import '../redesign/solara-home.css'
import '../redesign/solara-explore.css'
import '../redesign/solara-smart.css'
import './travel.css'

type Units = 'metric' | 'imperial'
type Screen = 'plan' | 'route' | 'best'

function readPrefs(): { units: Units; last: LocationResult | null } {
  try {
    const p = JSON.parse(localStorage.getItem('atmos-weather-prefs-v2') || '{}')
    return { units: p.units === 'imperial' ? 'imperial' : 'metric', last: p.lastLocation ?? null }
  } catch {
    return { units: 'metric', last: null }
  }
}

/** A saved spot with no place name (just "53.13, -108.29") reads as "Your location" */
const isCoords = (n: string) => /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(n.trim())

const toPlace = (l: LocationResult): Place => ({
  name: isCoords(l.name) ? 'Your location' : l.name,
  label: isCoords(l.name) ? 'Your location' : [l.name, l.admin1].filter(Boolean).join(', '),
  lat: l.latitude,
  lon: l.longitude,
})

const deg = (c: number, u: Units) => Math.round(u === 'imperial' ? c * 1.8 + 32 : c)
const dist = (m: number, u: Units) => (u === 'imperial' ? `${Math.round(m / 1609.34)} mi` : `${Math.round(m / 1000)} km`)
const speed = (k: number, u: Units) => (u === 'imperial' ? `${Math.round(k / 1.609)} mph` : `${Math.round(k)} km/h`)

/** next half hour from now */
function nextHalfHour(): number {
  return Math.ceil(Date.now() / 1800000) * 1800
}

function dayWord(t: number): string {
  const d = new Date(t * 1000)
  const today = new Date()
  const tom = new Date()
  tom.setDate(today.getDate() + 1)
  if (d.toDateString() === today.toDateString()) return 'today'
  if (d.toDateString() === tom.toDateString()) return 'tomorrow'
  return d.toLocaleDateString(undefined, { weekday: 'long' })
}

// ── place picker ───────────────────────────────────────────────────────────

function PlaceField({ label, value, onPick, onClear }: { label: string; value: Place | null; onPick: (p: Place) => void; onClear?: () => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<LocationResult[]>([])
  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setHits([])
      return
    }
    let live = true
    const id = setTimeout(() => {
      searchLocations(q.trim())
        .then((r) => live && setHits(r.slice(0, 6)))
        .catch(() => live && setHits([]))
    }, 250)
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [q, open])

  if (!open) {
    return (
      <div className="tv-field">
        <button type="button" className="rt-in" onClick={() => { setOpen(true); setQ('') }}>
          <small>{label}</small>
          <b className={value ? undefined : 'is-empty'}>{value ? value.label : 'Choose a town or city'}</b>
        </button>
        {onClear && (
          <button type="button" className="tv-x" aria-label={`Remove ${label.toLowerCase()}`} onClick={onClear}>
            ×
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="tv-search">
      <label className="rt-in">
        <small>{label}</small>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          placeholder="Search a town or city"
          aria-label={`${label}: search a town or city`}
        />
      </label>
      {hits.length > 0 && (
        <ul className="tv-hits" role="listbox">
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                className="sx-row"
                onClick={() => {
                  onPick(toPlace(h))
                  setOpen(false)
                }}
              >
                <span className="sx-row-main">{formatLocationLabel(h)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="tv-cancel" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  )
}

// ── page ───────────────────────────────────────────────────────────

interface Trip {
  routes: DriveRoute[]
  samplesBy: Sample[][]
  points: Place[]
}

const FORECAST_LIMIT_S = 3 * 86400

export function TravelPage() {
  const prefs = useMemo(readPrefs, [])
  const units = prefs.units
  const [screen, setScreen] = useState<Screen>('plan')
  const [from, setFrom] = useState<Place | null>(prefs.last ? toPlace(prefs.last) : null)
  const [to, setTo] = useState<Place | null>(null)
  const [stop, setStop] = useState<Place | null>(null)
  const [showStop, setShowStop] = useState(false)
  const [leaveNow, setLeaveNow] = useState(true)
  const [picked, setPicked] = useState<number>(nextHalfHour)
  const [trip, setTrip] = useState<Trip | null>(null)
  const [choice, setChoice] = useState(0)
  const [dialOpen, setDialOpen] = useState(false)
  const [depart, setDepart] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [, setNamesTick] = useState(0)
  const [recent, setRecent] = useState<RecentTrip[]>(loadRecent)
  const namer = useRef<AbortController | null>(null)

  useEffect(() => () => namer.current?.abort(), [])

  const nowS = () => Math.floor(Date.now() / 1000)
  const departAt = (): number => (leaveNow ? nowS() : Math.max(nowS(), picked))

  const startNaming = (samples: Sample[]) => {
    namer.current?.abort()
    if (samples.slice(1, -1).every((x) => x.name)) return
    const ctl = new AbortController()
    namer.current = ctl
    void nameSamples(samples, () => setNamesTick((n) => n + 1), ctl.signal)
  }

  const chooseRoute = (i: number) => {
    if (!trip || i === choice || !trip.routes[i]) return
    setChoice(i)
    startNaming(trip.samplesBy[i])
  }

  async function check(f = from, t = to, s = showStop ? stop : null) {
    if (!f || !t) return
    setBusy(true)
    setError('')
    namer.current?.abort()
    try {
      const points = [f, ...(s ? [s] : []), t]
      const routes = await fetchDrives(points)
      const samplesBy = routes.map((route) => {
        const samples = samplePoints(route)
        samples[0].name = f.name
        samples[samples.length - 1].name = t.name
        return samples
      })
      // one forecast request covers every point on every route option
      await fetchSampleWeather(samplesBy.flat())
      const d = departAt()
      const last = samplesBy[0][0].hours?.time.at(-1) ?? 0
      if (d + routes[0].durationS > last + 3600) throw new Error('That trip goes past the end of the forecast. Pick a time within the next three days.')
      setTrip({ routes, samplesBy, points })
      setChoice(0)
      setDepart(d)
      setDialOpen(false)
      setScreen('route')
      const r: RecentTrip = { from: f, stop: s, to: t, durationS: routes[0].durationS }
      saveRecent(r)
      setRecent(loadRecent())
      startNaming(samplesBy[0])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong checking that drive.')
    } finally {
      setBusy(false)
    }
  }

  const route = trip?.routes[choice] ?? null
  const samples = trip?.samplesBy[choice] ?? null
  const plan: TripPlan | null = useMemo(
    () => (route && samples ? planFor(route, samples, depart) : null),
    // names arrive later; the plan itself only depends on route + time
    [route, samples, depart],
  )
  /** the same departure on every route option, to compare them */
  const routePlans = useMemo(
    () => (trip ? trip.routes.map((r, i) => planFor(r, trip.samplesBy[i], depart)) : []),
    [trip, depart],
  )

  const options = useMemo(() => {
    if (!route || !samples) return []
    const now = Math.floor(Date.now() / 1000)
    const base = Math.max(now, Math.min(depart, now + 36 * 3600)) - 3 * 3600
    return bestDeparture(route, samples, departures(Math.max(now, base), 12))
  }, [route, samples, depart])
  const best = useMemo(() => options.reduce<TripPlan | null>((b, o) => (!b || o.score < b.score - 0.3 ? o : b), null), [options])

  const routeScene: SceneKey = useMemo(() => {
    const w = plan?.worst?.wx ?? plan?.legs[0]?.wx
    return w ? sceneFor(w.code, w.isDay) : 'partly'
  }, [plan])

  const title = trip ? `${trip.points[0].name} → ${trip.points[trip.points.length - 1].name}` : ''
  const legName = (s: Sample, i: number, n: number) => s.name ?? (i === 0 ? 'Start' : i === n - 1 ? 'Arrive' : `${dist(s.at, units)} in`)

  async function share() {
    if (!trip || !plan) return
    const lines = plan.legs.map((l, i) => `${fmtClock(l.eta)} ${legName(l.sample, i, plan.legs.length)}: ${l.wx ? `${COND_LABEL[l.wx.cond]}, ${deg(l.wx.temp, units)}°` : '—'}`)
    const text = `${title}, leaving ${fmtClock(plan.depart)} ${dayWord(plan.depart)}\n${lines.join('\n')}\n— Solara Weather`
    try {
      if (navigator.share) await navigator.share({ title: `${title} drive`, text })
      else await navigator.clipboard.writeText(text)
    } catch {
      /* cancelled */
    }
  }

  // ── plan screen ──
  if (screen === 'plan' || !trip || !plan || !route) {
    return (
      <div className="sx tv">
        <SkyBackground scene="partly" phase="day" />
        <main className="sx-main">
          <header className="ex-head">
            <h1>Travel</h1>
            <p>The weather the whole way, at the time you'll be there</p>
          </header>
          <section className="sx-card sx-glass tv-form">
            <PlaceField label="From" value={from} onPick={setFrom} />
            {showStop && <PlaceField label="Stop" value={stop} onPick={setStop} onClear={() => { setStop(null); setShowStop(false) }} />}
            <PlaceField label="To" value={to} onPick={setTo} />
            {!showStop && (
              <button type="button" className="sx-row tv-add" onClick={() => setShowStop(true)}>
                + Add a stop
              </button>
            )}
          </section>
          <span className="sx-label tv-lbl">Leaving</span>
          <div className="rt-pills" role="group" aria-label="Leaving day">
            <button type="button" className={`sx-pill${leaveNow ? ' is-on' : ''}`} aria-pressed={leaveNow} onClick={() => setLeaveNow(true)}>
              Now
            </button>
            {[0, 1, 2].map((i) => {
              const d0 = dayStart(nowS()) + i * 86400
              const on = !leaveNow && dayStart(picked) === d0
              const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(d0 * 1000).toLocaleDateString(undefined, { weekday: 'long' })
              return (
                <button
                  key={i}
                  type="button"
                  className={`sx-pill${on ? ' is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    setLeaveNow(false)
                    // keep the same clock time on the new day
                    const tod = leaveNow ? nextHalfHour() - dayStart(nextHalfHour()) : picked - dayStart(picked)
                    setPicked(Math.max(nowS(), d0 + tod))
                  }}
                >
                  {label}
                </button>
              )
            })}
          </div>
          {!leaveNow && (
            <section className="sx-card sx-glass tv-dialcard">
              <TimeDial value={picked} min={nowS()} max={nowS() + FORECAST_LIMIT_S} onChange={setPicked} />
            </section>
          )}
          {error && (
            <div className="sx-card sx-glass sx-alert" role="alert">
              <Icon.warn />
              <span>{error}</span>
            </div>
          )}
          <button type="button" className="sx-save rt-go" disabled={!from || !to || busy} onClick={() => check()}>
            {busy ? 'Checking the drive…' : 'Check the drive'}
          </button>
          {recent.length > 0 && (
            <>
              <span className="sx-label tv-lbl">Recent trips</span>
              <section className="sx-card sx-glass" style={{ padding: 4 }}>
                {recent.map((r) => (
                  <button
                    key={`${r.from.label}|${r.stop?.label ?? ''}|${r.to.label}`}
                    type="button"
                    className="sx-row"
                    disabled={busy}
                    onClick={() => {
                      setFrom(r.from)
                      setTo(r.to)
                      setStop(r.stop ?? null)
                      setShowStop(Boolean(r.stop))
                      void check(r.from, r.to, r.stop ?? null)
                    }}
                  >
                    <span className="sx-row-main">
                      {r.from.name} → {r.stop ? `${r.stop.name} → ` : ''}
                      {r.to.name}
                    </span>
                    <small className="tv-muted">{fmtDuration(r.durationS)}</small>
                    <Icon.chevron />
                  </button>
                ))}
              </section>
            </>
          )}
        </main>
        <TabBar active="travel" />
      </div>
    )
  }

  const n = plan.legs.length
  const worst = plan.worst
  const bestIsBetter = best && best.depart !== plan.depart && best.score < plan.score - 0.3

  // ── when to leave ──
  if (screen === 'best') {
    return (
      <div className="sx tv">
        <SkyBackground scene={routeScene} phase="day" />
        <main className="sx-main">
          <header className="ex-head">
            <button type="button" className="tv-back" onClick={() => setScreen('route')}>
              <span aria-hidden="true">‹</span> {title}
            </button>
            <h1>When to leave</h1>
            <p>Each bar is the drive from start to finish, coloured by the weather</p>
          </header>
          {best && (
            <div className="sx-card sx-glass sx-tip">
              <Icon.sparkle />
              <p>
                <strong>Leave at {fmtClock(best.depart)} {dayWord(best.depart)}.</strong>{' '}
                {best.worst?.wx
                  ? `It's still the easiest of these, but expect ${COND_LABEL[best.worst.wx.cond].toLowerCase()} near ${legName(best.worst.sample, plan.legs.indexOf(best.worst), n)}.`
                  : best.darkShare > 0.5
                    ? 'The drive stays dry, though much of it is after dark.'
                    : 'The drive stays dry the whole way.'}
              </p>
            </div>
          )}
          <section className="sx-card sx-glass tv-opts">
            {options.map((o) => {
              const isBest = best?.depart === o.depart
              const isOn = o.depart === plan.depart
              return (
                <button
                  key={o.depart}
                  type="button"
                  className={`rt-opt${isBest ? ' best' : ''}${isOn ? ' on' : ''}`}
                  onClick={() => {
                    setDepart(o.depart)
                    setScreen('route')
                  }}
                  aria-label={`Leave at ${fmtClock(o.depart)}: ${summary(o)}`}
                >
                  <b>{fmtClock(o.depart)}</b>
                  <div>
                    <div className="rt-bar" aria-hidden="true">
                      {o.legs.map((l, i) => (
                        <i key={i} style={{ background: legColour(l.wx) }} />
                      ))}
                    </div>
                    <small>{summary(o)}</small>
                  </div>
                </button>
              )
            })}
            <Key />
          </section>
        </main>
        <TabBar active="travel" />
      </div>
    )
  }

  // ── route ──
  return (
    <div className="sx tv">
      <SkyBackground scene={routeScene} phase={plan.legs[0]?.wx?.isDay === false ? 'night' : 'day'} />
      <main className="sx-main">
        <header className="ex-head">
          <button type="button" className="tv-back" onClick={() => setScreen('plan')}>
            <span aria-hidden="true">‹</span> Change trip
          </button>
          <h1 className="tv-title">{title}</h1>
          <p>
            {dist(route.distanceM, units)} · {fmtDuration(route.durationS)} ·{' '}
            <button type="button" className="tv-when" aria-expanded={dialOpen} onClick={() => setDialOpen((o) => !o)}>
              leaving {fmtClock(plan.depart)} {dayWord(plan.depart)} <span aria-hidden="true">▾</span>
            </button>
          </p>
        </header>
        {dialOpen && (
          <section className="sx-card sx-glass tv-dialcard">
            <div className="rt-pills" role="group" aria-label="Leaving day">
              {[0, 1, 2].map((i) => {
                const d0 = dayStart(nowS()) + i * 86400
                const on = dayStart(depart) === d0
                const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(d0 * 1000).toLocaleDateString(undefined, { weekday: 'long' })
                return (
                  <button key={i} type="button" className={`sx-pill${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => setDepart(Math.max(nowS(), d0 + (depart - dayStart(depart))))}>
                    {label}
                  </button>
                )
              })}
            </div>
            <TimeDial value={depart} min={nowS()} max={nowS() + FORECAST_LIMIT_S - route.durationS} onChange={setDepart} />
          </section>
        )}
        {worst?.wx ? (
          <div className="sx-card sx-glass sx-alert">
            <Icon.warn />
            <span>
              <strong>
                {COND_LABEL[worst.wx.cond]} near {legName(worst.sample, plan.legs.indexOf(worst), n)}
              </strong>{' '}
              around {fmtClock(worst.eta)}.
              {bestIsBetter && best ? ` Leaving at ${fmtClock(best.depart)} looks easier.` : ''}
            </span>
          </div>
        ) : (
          <div className="sx-card sx-glass sx-tip">
            <Icon.sparkle />
            <p>
              <strong>No rough weather on the way.</strong>
              {plan.darkShare > 0.5 ? ' Most of the drive is after dark.' : ' Have a good drive.'}
            </p>
          </div>
        )}
        <section className="sx-card sx-glass tv-mapcard" aria-label="Route map">
          <RouteMap routes={trip.routes} choice={choice} plan={plan} units={units} onChoose={chooseRoute} />
        </section>
        {trip.routes.length > 1 && (
          <section className="sx-card sx-glass tv-routes" aria-label="Route options">
            {trip.routes.map((r, i) => {
              const p = routePlans[i]
              const rough = p?.worst?.wx ? COND_LABEL[p.worst.wx.cond] : 'No rough weather'
              const extra = Math.round((r.durationS - trip.routes[0].durationS) / 60)
              return (
                <button key={i} type="button" className={`tv-route${i === choice ? ' is-on' : ''}`} aria-pressed={i === choice} onClick={() => chooseRoute(i)}>
                  <b>{r.name ? r.name : i === 0 ? 'Fastest' : `Option ${i + 1}`}</b>
                  <small>
                    {fmtDuration(r.durationS)}
                    {extra > 0 ? ` (+${extra} min)` : ''} · {dist(r.distanceM, units)}
                  </small>
                  <small className={p?.worst ? 'is-warn' : undefined}>{rough}</small>
                </button>
              )
            })}
          </section>
        )}
        <section className="sx-card sx-glass tv-stops" aria-label="Along the way">
          {plan.legs.map((l, i) => {
            const w = l.wx
            const warn = w && ['blow', 'ice', 'storm', 'fog', 'snow'].includes(w.cond)
            return (
              <div key={i} className={`rt-stop${warn ? ' warn' : ''}`}>
                <time>{fmtClock(l.eta)}</time>
                {w ? <FilledIcon code={w.code} night={!w.isDay} size={28} /> : <span />}
                <span style={{ minWidth: 0 }}>
                  <b>{legName(l.sample, i, n)}</b>
                  <small>{w ? detail(w, units) : 'No forecast'}</small>
                </span>
                <span className="t">{w ? `${deg(w.temp, units)}°` : ''}</span>
              </div>
            )
          })}
        </section>
        <div className="rt-pills">
          <button type="button" className="sx-save rt-go" style={{ flex: 1, margin: 0 }} onClick={() => setScreen('best')}>
            Best time to leave
          </button>
          <button type="button" className="sx-pill" onClick={share}>
            Share
          </button>
        </div>
        <p className="rt-note">
          Forecast at each point for the time you'll get there. Check road reports before you go.
          {route.provider === 'apple' ? ' Route by Apple Maps.' : ' Route © OpenStreetMap contributors.'}
        </p>
      </main>
      <TabBar active="travel" />
    </div>
  )

  function detail(w: NonNullable<TripPlan['legs'][number]['wx']>, u: Units): string {
    const bits = [COND_LABEL[w.cond]]
    if (w.cond === 'snow' || w.cond === 'blow') {
      if (w.snow >= 0.1) bits.push(u === 'imperial' ? `${(w.snow / 2.54).toFixed(1)} in/h` : `${w.snow.toFixed(1)} cm/h`)
    } else if (w.precip >= 0.2) bits.push(u === 'imperial' ? `${(w.precip / 25.4).toFixed(2)} in/h` : `${w.precip.toFixed(1)} mm/h`)
    if (w.gust >= 40) bits.push(`gusts ${speed(w.gust, u)}`)
    if (w.cond === 'fog' && Number.isFinite(w.vis) && w.vis < 1000) bits.push('low visibility')
    if (!w.isDay) bits.push('dark')
    return bits.join(' · ')
  }

  function summary(o: TripPlan): string {
    const conds = Array.from(new Set(o.legs.map((l) => l.wx?.cond).filter(Boolean))) as (keyof typeof COND_LABEL)[]
    const rough = conds.filter((c) => !['clear', 'cloud'].includes(c)).map((c) => COND_LABEL[c].toLowerCase())
    const joined = rough.slice(0, 2).join(' and ')
    const main = joined ? joined[0].toUpperCase() + joined.slice(1) : conds.includes('cloud') ? 'Cloudy, dry' : 'Clear, dry'
    const dark = o.darkShare > 0.6 ? ' · mostly after dark' : o.darkShare > 0 ? ' · ends after dark' : ''
    return `${main}${dark} · arrive ${fmtClock(o.arrive)}`
  }
}

function legColour(wx: TripPlan['legs'][number]['wx']): string {
  if (!wx) return COND_COLOUR.cloud
  if (!wx.isDay && (wx.cond === 'clear' || wx.cond === 'cloud')) return DARK_COLOUR
  return COND_COLOUR[wx.cond]
}

function Key() {
  const items: [string, string][] = [
    [COND_COLOUR.clear, 'Clear'],
    [COND_COLOUR.cloud, 'Cloudy'],
    [COND_COLOUR.rain, 'Rain'],
    [COND_COLOUR.snow, 'Snow'],
    [COND_COLOUR.blow, 'Blowing snow'],
    [COND_COLOUR.ice, 'Freezing rain'],
    [COND_COLOUR.fog, 'Fog'],
    [DARK_COLOUR, 'After dark'],
  ]
  return (
    <div className="rt-key tv-keyrow">
      {items.map(([c, l]) => (
        <span key={l}>
          <i style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  )
}
