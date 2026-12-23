import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { COND_COLOUR, DARK_COLOUR, cumulative, type DriveRoute, type TripPlan } from './trip'

const STYLE = 'https://tiles.openfreemap.org/styles/dark'

/** The route drawn in the colour of the weather you'll drive through, with a dot at each town. */
export function RouteMap({ route, plan, units }: { route: DriveRoute; plan: TripPlan | null; units: 'metric' | 'imperial' }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const ready = useRef(false)
  const latest = useRef({ route, plan, units })
  latest.current = { route, plan, units }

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
      m.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addSource('towns', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': 'rgba(8,16,38,0.85)', 'line-width': 9 },
      })
      m.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'c'], 'line-width': 5 },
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
      draw(m, latest.current.route, latest.current.plan, latest.current.units, true)
    })
    return () => {
      ready.current = false
      m.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    if (map.current && ready.current) draw(map.current, route, plan, units, false)
  }, [route, plan, units])

  useEffect(() => {
    if (map.current && ready.current) fit(map.current, route)
  }, [route])

  return <div ref={el} className="tv-map" role="img" aria-label="Map of the route, coloured by the weather along the way" />
}

function fit(m: MapLibreMap, route: DriveRoute) {
  const b = new maplibregl.LngLatBounds()
  for (const [lat, lon] of route.coords) b.extend([lon, lat])
  m.fitBounds(b, { padding: 36, duration: 0, maxZoom: 11 })
}

function draw(m: MapLibreMap, route: DriveRoute, plan: TripPlan | null, units: 'metric' | 'imperial', first: boolean) {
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
  if (first) fit(m, route)
}
