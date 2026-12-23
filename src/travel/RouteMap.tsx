import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '../lib/maplibreWorker'
import { COND_COLOUR, DARK_COLOUR, cumulative, type DriveRoute, type TripPlan } from './trip'

const STYLE = 'https://tiles.openfreemap.org/styles/dark'

/** The route drawn in the colour of the weather you'll drive through, with a dot at each town. */
export function RouteMap({
  routes,
  choice,
  plan,
  units,
  onChoose,
}: {
  routes: DriveRoute[]
  choice: number
  plan: TripPlan | null
  units: 'metric' | 'imperial'
  onChoose: (i: number) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const ready = useRef(false)
  const latest = useRef({ routes, choice, plan, units, onChoose })
  latest.current = { routes, choice, plan, units, onChoose }

  useEffect(() => {
    if (!el.current) return
    const m = new maplibregl.Map({
      container: el.current,
      style: STYLE,
      attributionControl: { compact: true },
      interactive: true,
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.current = m
    m.on('load', () => {
      m.addSource('alts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({
        id: 'alts-line',
        type: 'line',
        source: 'alts',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': 'rgba(170,180,200,0.45)', 'line-width': 3.5, 'line-dasharray': [1.6, 1.4] },
      })
      // wide invisible line so the other routes are easy to tap
      m.addLayer({
        id: 'alts-hit',
        type: 'line',
        source: 'alts',
        paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 24 },
      })
      m.on('click', 'alts-hit', (e) => {
        const i = Number(e.features?.[0]?.properties?.i)
        if (Number.isFinite(i)) latest.current.onChoose(i)
      })
      m.on('mouseenter', 'alts-hit', () => (m.getCanvas().style.cursor = 'pointer'))
      m.on('mouseleave', 'alts-hit', () => (m.getCanvas().style.cursor = ''))
      m.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addSource('towns', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': 'rgba(8,16,38,0.9)', 'line-width': 11 },
      })
      m.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'c'], 'line-width': 6.5 },
      })
      m.addLayer({
        id: 'towns',
        type: 'circle',
        source: 'towns',
        paint: {
          'circle-radius': ['case', ['get', 'end'], 7, 4.5],
          'circle-color': ['case', ['get', 'end'], '#FFD76A', '#FFFFFF'],
          'circle-stroke-color': 'rgba(8,16,38,0.9)',
          'circle-stroke-width': 2,
        },
      })
      m.addLayer({
        id: 'town-labels',
        type: 'symbol',
        source: 'towns',
        layout: {
          'text-field': ['get', 'label'],
          'text-size': 12,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-font': ['Noto Sans Bold'],
          'text-optional': true,
        },
        paint: { 'text-color': '#FFFFFF', 'text-halo-color': 'rgba(8,16,38,0.9)', 'text-halo-width': 1.5 },
      })
      ready.current = true
      const L = latest.current
      draw(m, L.routes, L.choice, L.plan, L.units)
      fit(m, L.routes)
    })
    return () => {
      ready.current = false
      m.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    if (map.current && ready.current) draw(map.current, routes, choice, plan, units)
  }, [routes, choice, plan, units])

  useEffect(() => {
    if (map.current && ready.current) fit(map.current, routes)
  }, [routes])

  return <div ref={el} className="tv-map" role="img" aria-label={routes.length > 1 ? "Map of the route, coloured by the weather along the way. Other routes are shown in grey; tap one to switch." : "Map of the route, coloured by the weather along the way"} />
}

function fit(m: MapLibreMap, routes: DriveRoute[]) {
  const b = new maplibregl.LngLatBounds()
  for (const r of routes) for (const [lat, lon] of r.coords) b.extend([lon, lat])
  m.fitBounds(b, { padding: 36, duration: 0, maxZoom: 11 })
}

function draw(m: MapLibreMap, routes: DriveRoute[], choice: number, plan: TripPlan | null, units: 'metric' | 'imperial') {
  const route = routes[choice]
  const alts: GeoJSON.Feature[] = routes
    .map((r, i) => ({ r, i }))
    .filter(({ i }) => i !== choice)
    .map(({ r, i }) => ({ type: 'Feature', properties: { i }, geometry: { type: 'LineString', coordinates: r.coords.map(([lat, lon]) => [lon, lat]) } }))
  ;(m.getSource('alts') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: alts })
  const cum = cumulative(route)
  const legs = plan?.legs ?? []
  // colour each stretch by the nearest sample's weather
  const colourAt = (d: number) => {
    if (!legs.length) return COND_COLOUR.clear
    let best = legs[0]
    for (const l of legs) if (Math.abs(l.sample.at - d) < Math.abs(best.sample.at - d)) best = l
    if (!best.wx) return COND_COLOUR.cloud
    if (!best.wx.isDay && (best.wx.cond === 'clear' || best.wx.cond === 'cloud')) return DARK_COLOUR
    return COND_COLOUR[best.wx.cond]
  }
  const features: GeoJSON.Feature[] = []
  let run: number[][] = []
  let runColour = ''
  route.coords.forEach(([lat, lon], i) => {
    const c = colourAt(cum[i])
    if (c !== runColour && run.length) {
      run.push([lon, lat])
      features.push({ type: 'Feature', properties: { c: runColour }, geometry: { type: 'LineString', coordinates: run } })
      run = []
    }
    runColour = c
    run.push([lon, lat])
  })
  if (run.length > 1) features.push({ type: 'Feature', properties: { c: runColour }, geometry: { type: 'LineString', coordinates: run } })
  ;(m.getSource('route') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features })

  const towns: GeoJSON.Feature[] = legs.map((l, i) => {
    const t = l.wx ? Math.round(units === 'imperial' ? l.wx.temp * 1.8 + 32 : l.wx.temp) : null
    const name = l.sample.name ?? ''
    return {
      type: 'Feature',
      properties: { end: i === 0 || i === legs.length - 1, label: name ? `${name}${t !== null ? ` ${t}°` : ''}` : '' },
      geometry: { type: 'Point', coordinates: [l.sample.lon, l.sample.lat] },
    }
  })
  ;(m.getSource('towns') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: towns })
}
