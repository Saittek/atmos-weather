import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import type { LocationResult } from '../api/types'
import type { Units } from '../utils/format'
import { Icon } from './icons'
import { TabBar } from './TabBar'
import './solara-home.css'

const RadarMap = lazy(() => import('../components/RadarMap').then((m) => ({ default: m.RadarMap })))

/** Full-screen radar in the living-sky style: map edge to edge, glass controls on top. */
export function RadarScreen({
  place,
  units,
  homeLocation,
}: {
  place: LocationResult
  units: Units
  homeLocation: LocationResult | null
}) {
  return (
    <div className="sx rx-screen">
      <h1 className="sx-sr">Radar for {place.name}</h1>
      <Link to="/" className="rx-place sx-glass" aria-label={`Back to today for ${place.name}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        <Icon.pin />
        <span>{place.name}</span>
      </Link>
      <Suspense
        fallback={
          <div className="rx-loading" role="status">
            Loading radar…
          </div>
        }
      >
        <RadarMap
          lat={place.latitude}
          lon={place.longitude}
          placeName={place.name}
          units={units}
          severeMode
          chaserOverlays
          mapId="radar-page-map"
          pageMode
          homeLocation={homeLocation}
          chrome="living"
          countryCode={place.country_code ?? null}
        />
      </Suspense>
      <TabBar active="radar" />
    </div>
  )
}
