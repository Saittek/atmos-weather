import { useEffect, useMemo, useRef, useState } from 'react'
import { searchLocations, formatLocationLabel } from '../api/weather'
import type { LocationResult } from '../api/types'
import { SkyBackground } from '../redesign/SkyBackground'
import { FilledIcon } from '../redesign/FilledIcon'
import { Icon } from '../redesign/icons'
import { TabBar } from '../redesign/TabBar'
import { sceneFor, type SceneKey } from '../redesign/scene'
import { RouteMap } from './RouteMap'
import {
  COND_COLOUR,
  COND_LABEL,
  DARK_COLOUR,
  bestDeparture,
  departures,
  fetchDrive,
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
type Leave = 'now' | 'hour' | 'morning' | 'pick'

function readPrefs(): { units: Units; last: LocationResult | null } {
  try {
    const p = JSON.parse(localStorage.getItem('atmos-weather-prefs-v2') || '{}')
    return { units: p.units === 'imperial' ? 'imperial' : 'metric', last: p.lastLocation ?? null }
  } catch {
    return { units: 'metric', last: null }
  }
}

const toPlace = (l: LocationResult): Place => ({
  name: l.name,
  label: [l.name, l.admin1].filter(Boolean).join(', '),
  lat: l.latitude,
  lon: l.longitude,
})

const deg = (c: number, u: Units) => Math.round(u === 'imperial' ? c * 1.8 + 32 : c)
const dist = (m: number, u: Units) => (u === 'imperial' ? `${Math.round(m / 1609.34)} mi` : `${Math.round(m / 1000)} km`)
const speed = (k: number, u: Units) => (u === 'imperial' ? `${Math.round(k / 1.609)} mph` : `${Math.round(k)} km/h`)

function nextMorning(): number {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(9, 0, 0, 0)
  return Math.floor(d.getTime() / 1000)
}

function localInputValue(t: number): string {
  const d = new Date(t * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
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
  route: DriveRoute
  samples: Sample[]
  points: Place[]
}

export function TravelPage() {
  const prefs = useMemo(readPrefs, [])
  const units = prefs.units
  const [screen, setScreen] = useState<Screen>('plan')
  const [from, setFrom] = useState<Place | null>(prefs.last ? toPlace(prefs.last) : null)
  const [to, setTo] = useState<Place | null>(null)
  const [stop, setStop] = useState<Place | null>(null)
  const [showStop, setShowStop] = useState(false)
  const [leave, setLeave] = useState<Leave>('now')
  const [picked, setPicked] = useState<number>(() => Math.ceil(Date.now() / 3600000) * 3600 + 3600)
  const [trip, setTrip] = useState<Trip | null>(null)
  const [depart, setDepart] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [, setNamesTick] = useState(0)
  const [recent, setRecent] = useState<RecentTrip[]>(loadRecent)
  const namer = useRef<AbortController | null>(null)

  useEffect(() => () => namer.current?.abort(), [])

  const departAt = (): number => {
    const now = Math.floor(Date.now() / 1000)
    if (leave === 'hour') return Math.ceil(now / 3600) * 3600 + 3600
    if (leave === 'morning') return nextMorning()
    if (leave === 'pick') return Math.max(now, picked)
    return now
  }

  async function check(f = from, t = to, s = showStop ? stop : null) {
    if (!f || !t) return
    setBusy(true)
    setError('')
    namer.current?.abort()
    try {
      const points = [f, ...(s ? [s] : []), t]
      const route = await fetchDrive(points)
      const samples = samplePoints(route)
      samples[0].name = f.name
      samples[samples.length - 1].name = t.name
      await fetchSampleWeather(samples)
      const d = departAt()
      const last = samples[0].hours?.time.at(-1) ?? 0
      if (d + route.durationS > last + 3600) throw new Error('That trip goes past the end of the forecast. Pick a time within the next three days.')
      setTrip({ route, samples, points })
      setDepart(d)
      setScreen('route')
      const r: RecentTrip = { from: f, stop: s, to: t, durationS: route.durationS }
      saveRecent(r)
      setRecent(loadRecent())
      const ctl = new AbortController()
      namer.current = ctl
      void nameSamples(samples, () => setNamesTick((n) => n + 1), ctl.signal)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong checking that drive.')
    } finally {
      setBusy(false)
    }
  }

  const plan: TripPlan | null = useMemo(
    () => (trip ? planFor(trip.route, trip.samples, depart) : null),
    // names arrive later; the plan itself only depends on route + time
    [trip, depart],
  )

  const options = useMemo(() => {
    if (!trip) return []
    const now = Math.floor(Date.now() / 1000)
    const base = Math.max(now, Math.min(depart, now + 36 * 3600)) - 3 * 3600
    return bestDeparture(trip.route, trip.samples, departures(Math.max(now, base), 12))
  }, [trip, depart])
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
  if (screen === 'plan' || !trip || !plan) {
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
          <div className="rt-pills" role="group" aria-label="Leaving">
            {(
              [
                ['now', 'Now'],
                ['hour', `At ${fmtClock(Math.ceil(Date.now() / 3600000) * 3600 + 3600)}`],
                ['morning', 'Tomorrow 9 AM'],
                ['pick', 'Pick a time'],
              ] as [Leave, string][]
            ).map(([k, l]) => (
              <button key={k} type="button" className={`sx-pill${leave === k ? ' is-on' : ''}`} aria-pressed={leave === k} onClick={() => setLeave(k)}>
                {l}
              </button>
            ))}
          </div>
          {leave === 'pick' && (
            <label className="rt-in tv-time">
              <small>Leaving at</small>
              <input
                type="datetime-local"
                value={localInputValue(picked)}
                min={localInputValue(Math.floor(Date.now() / 1000))}
                max={localInputValue(Math.floor(Date.now() / 1000) + 3 * 86400)}
                onChange={(e) => {
                  const t = new Date(e.target.value).getTime()
                  if (Number.isFinite(t)) setPicked(Math.floor(t / 1000))
                }}
              />
            </label>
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
            {dist(trip.route.distanceM, units)} · {fmtDuration(trip.route.durationS)} · leaving {fmtClock(plan.depart)} {dayWord(plan.depart)}
          </p>
        </header>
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
          <RouteMap route={trip.route} plan={plan} units={units} />
        </section>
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
          {trip.route.provider === 'apple' ? ' Route by Apple Maps.' : ' Route © OpenStreetMap contributors.'}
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
