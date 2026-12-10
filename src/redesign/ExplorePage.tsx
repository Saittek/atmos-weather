import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useWeather } from '../hooks/useWeather'
import { filterActiveAlerts } from '../utils/activeAlerts'
import { effectiveWeatherCode } from '../utils/weatherCodes'
import { buildStargazeBrief, gradeLabel } from '../utils/stargaze'
import { moonPhase } from '../utils/moon'
import { SkyBackground } from './SkyBackground'
import { sceneFor } from './scene'
import { Icon } from './icons'
import { TabBar } from './TabBar'
import './solara-home.css'
import './solara-explore.css'

/** Explore hub: big cards for each special mode, each with a live one-line teaser. */
export function ExplorePage() {
  const w = useWeather()
  const { weather, location, air, units } = w
  const alerts = useMemo(() => filterActiveAlerts(w.alerts), [w.alerts])

  const scene = useMemo(() => {
    const c = weather?.current
    if (!c) return 'night' as const
    return sceneFor(effectiveWeatherCode(c.weather_code, { air, humidity: c.relative_humidity_2m }), c.is_day === 1)
  }, [weather, air])

  const stars = useMemo(() => {
    if (!weather || !location) return null
    try {
      const b = buildStargazeBrief(weather, { lat: location.latitude, lon: location.longitude, air })
      return { grade: gradeLabel(b.tonightGrade), moon: b.moon }
    } catch {
      return null
    }
  }, [weather, location, air])

  const moon = stars?.moon ?? moonPhase()
  const q = location
    ? `?lat=${location.latitude.toFixed(4)}&lon=${location.longitude.toFixed(4)}&name=${encodeURIComponent(location.name)}`
    : ''

  return (
    <div className="sx">
      <SkyBackground scene={scene} />
      <div className="ex-dim" aria-hidden="true" />
      <main className="sx-main">
        <header className="ex-head">
          <h1>Explore</h1>
          {location && (
            <p>
              <Icon.pin size={14} /> {location.name}
            </p>
          )}
        </header>

        <Link to={`/stargaze${q}`} className="ex-card ex-stars">
          <span className="ex-art" aria-hidden="true">
            <span
              className="ex-moon"
              style={{ ['--lit' as string]: `${moon.illumination}%`, transform: moon.phase > 0.5 ? 'scaleX(-1)' : undefined }}
            />
          </span>
          <span className="ex-kicker">Stargazing</span>
          <span className="ex-title">{stars ? `Tonight: ${stars.grade}` : 'Tonight’s sky'}</span>
          <span className="ex-sub">
            {moon.name}, {moon.illumination}% lit · tap for the best hours
          </span>
        </Link>

        <Link to={`/chase${q}`} className="ex-card ex-storm">
          <span className="ex-art" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="120" height="120"><path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="#FFD27A" /></svg>
          </span>
          <span className="ex-kicker">Storm chaser</span>
          <span className="ex-title">
            {alerts.length > 0 ? `${alerts.length} active alert${alerts.length > 1 ? 's' : ''}` : 'All quiet nearby'}
          </span>
          <span className="ex-sub">
            {alerts.length > 0 ? alerts[0].event : 'Live radar, storm tracks, reports and outlooks'}
          </span>
        </Link>

        <Link to="/globe" className="ex-card ex-globe">
          <span className="ex-art" aria-hidden="true">
            <span className="ex-earth" />
          </span>
          <span className="ex-kicker">Global view</span>
          <span className="ex-title">Weather on a 3D Earth</span>
          <span className="ex-sub">Spin the planet to see clouds, rain and storms everywhere</span>
        </Link>

        <section className="ex-tools" aria-label="More">
          <Link to={`/radar${q}`} className="ex-tool sx-glass">
            <Icon.radar size={22} />
            <span>Radar</span>
          </Link>
          <Link to="/classic" className="ex-tool sx-glass">
            <Icon.layout size={22} />
            <span>All panels</span>
          </Link>
        </section>

        <section className="sx-card sx-glass ex-settings" aria-label="Settings">
          <p className="sx-label">Units</p>
          <div className="sx-seg" role="group" aria-label="Units">
            <button type="button" aria-pressed={units === 'metric'} onClick={() => w.setUnits('metric')}>
              °C · km/h
            </button>
            <button type="button" aria-pressed={units === 'imperial'} onClick={() => w.setUnits('imperial')}>
              °F · mph
            </button>
          </div>
        </section>
      </main>
      <TabBar active="explore" alertCount={alerts.length} />
    </div>
  )
}
