/**
 * Solara HD Radar — MapLibre GL (rebuild).
 * Dual-buffer frames: keep the last radar image up until the next tiles load, then fade.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '../lib/maplibreWorker'
import './solara-radar.css'
import {
  RADAR_SOURCES,
  defaultSourceForLocation,
  fetchRainViewerMaps,
  getMapboxToken,
  getSourceMeta,
  isCanadaRadarRegion,
  isNexradMosaicRegion,
  frameUsesWms,
  loadFrames,
  primaryTileUrl,
  type RadarFrame,
  type RadarSourceId,
} from '../api/radar'
import {
  fetchNexradStormTracks,
  fetchSpcStormReports,
  fetchStormWarnings,
  nearestNexrad,
  stormMotionTip,
  velocityTileUrl,
  type StormReport,
  type StormWarning,
} from '../api/severeLayers'
import { fetchFiresNear, type FireHotspot } from '../api/fires'
import type { LocationResult } from '../api/types'
import type { Units } from '../utils/format'
import { formatRadarTime } from '../utils/format'
import { useI18n } from '../i18n/I18nProvider'
import { isConstrainedDevice } from '../utils/device'
import { RadarChrome } from '../redesign/RadarChrome'

export interface MapFocusRequest {
  lat: number
  lon: number
  zoom?: number
  token?: number | string
}

export interface SolaraRadarProps {
  lat: number
  lon: number
  placeName: string
  units: Units
  severeMode?: boolean
  mapId?: string
  pageMode?: boolean
  chaserOverlays?: boolean
  initialSource?: RadarSourceId
  focusRequest?: MapFocusRequest | null
  threatPolygons?: StormWarning[] | null
  homeLocation?: LocationResult | null
  /** Compact looping map with no chrome — home peek */
  peek?: boolean
  /** 'living' = redesigned glass timeline + layers sheet (new home flow) */
  chrome?: 'classic' | 'living'
  /** ISO-2 country of the place, used to pick the best regional radar */
  countryCode?: string | null
}

type SpeedKey = 'slow' | 'normal' | 'fast'
type BasemapId = 'dark' | 'street' | 'sat'

const HOLD_MS: Record<SpeedKey, number> = { slow: 750, normal: 520, fast: 320 }
const FADE_MS: Record<SpeedKey, number> = { slow: 450, normal: 300, fast: 180 }

function sleep(ms: number, cancelled: () => boolean) {
  return new Promise<void>((resolve) => {
    if (ms <= 0 || cancelled()) {
      resolve()
      return
    }
    const t = window.setTimeout(resolve, ms)
    const poll = window.setInterval(() => {
      if (!cancelled()) return
      window.clearTimeout(t)
      window.clearInterval(poll)
      resolve()
    }, 40)
    window.setTimeout(() => window.clearInterval(poll), ms + 20)
  })
}

/**
 * Frame stack: every radar frame gets its own raster source + layer, kept hidden (opacity 0)
 * once loaded, so playing the loop only flips opacity — no re-downloading between frames.
 */
type FrameLayer = { src: string; lyr: string; url: string; used: number }
type RadarBufState = { url: string | null; layers: Map<string, FrameLayer>; seq: number }
const MAX_FRAME_LAYERS = 20

/** Frames the loop plays: at most 16, evenly spaced, always ending on the latest */
function loopIndices(n: number): number[] {
  const want = Math.min(n, 16)
  return Array.from({ length: want }, (_, k) => Math.round(((n - 1) * k) / Math.max(1, want - 1))).filter(
    (v, k, a) => a.indexOf(v) === k,
  )
}

function newRadarBufs(): RadarBufState {
  return { url: null, layers: new Map(), seq: 0 }
}

type MapLibreNS = {
  Map: typeof maplibregl.Map
  NavigationControl: typeof maplibregl.NavigationControl
  Marker: typeof maplibregl.Marker
}

function radarNativeMaxZoom(product: RadarSourceId, frame: RadarFrame | null): number {
  // WMS is rendered per-view, so keep requesting at high zoom.
  // XYZ mosaics must cap at native z so MapLibre overzooms instead of 404ing.
  if (frameUsesWms(product, frame)) return 14
  return getSourceMeta(product).maxNativeZoom
}

function getMapLibre(): MapLibreNS {
  const ns = maplibregl as unknown as MapLibreNS & { default?: MapLibreNS }
  if (typeof ns.Map === 'function') return ns
  if (ns.default && typeof ns.default.Map === 'function') return ns.default
  throw new Error('MapLibre failed to load')
}

function waitForBox(el: HTMLElement, timeoutMs = 2000): Promise<void> {
  if (el.clientWidth > 16 && el.clientHeight > 16) return Promise.resolve()
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      ro?.disconnect()
      window.clearTimeout(timer)
      resolve()
    }
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (el.clientWidth > 16 && el.clientHeight > 16) finish()
          })
        : null
    ro?.observe(el)
    const timer = window.setTimeout(finish, timeoutMs)
  })
}

/**
 * Key-free vector basemaps from OpenFreeMap (no account, no API key, commercial use OK).
 * CARTO raster tiles now need an API key and show an "API KEY REQUIRED" watermark without one.
 */
const OPENFREEMAP_STYLES: Partial<Record<BasemapId, string>> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  street: 'https://tiles.openfreemap.org/styles/liberty',
}

function buildBasemapStyle(
  id: BasemapId,
  mapboxToken: string | null,
): StyleSpecification | string {
  if (mapboxToken && id === 'dark') {
    return {
      version: 8,
      glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
      sources: {
        basemap: {
          type: 'raster',
          tiles: [
            `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/256/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(mapboxToken)}`,
          ],
          tileSize: 256,
          attribution: '© Mapbox © OpenStreetMap',
        },
      },
      layers: [
        {
          id: 'bg',
          type: 'background',
          paint: { 'background-color': '#0a0e18' },
        },
        { id: 'basemap', type: 'raster', source: 'basemap', minzoom: 0, maxzoom: 22 },
      ],
    }
  }

  const vector = OPENFREEMAP_STYLES[id]
  if (vector) return vector

  const catalog: Record<BasemapId, { tiles: string[]; attr: string }> = {
    dark: {
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
      attr: '© Esri, HERE, Garmin, © OSM',
    },
    street: {
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'],
      attr: '© Esri, HERE, Garmin, © OSM',
    },
    sat: {
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      attr: '© Esri',
    },
  }
  const b = catalog[id]
  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      basemap: {
        type: 'raster',
        tiles: b.tiles,
        tileSize: 256,
        attribution: b.attr,
      },
    },
    layers: [
      {
        id: 'bg',
        type: 'background',
        paint: { 'background-color': '#0a0e18' },
      },
      { id: 'basemap', type: 'raster', source: 'basemap', minzoom: 0, maxzoom: 22 },
    ],
  }
}

function radarBeforeId(map: MapLibreMap): string | undefined {
  // On vector basemaps, slot the radar under the first map label so place names stay readable
  const firstLabel = map
    .getStyle()
    ?.layers?.find((l) => l.type === 'symbol' && !l.id.startsWith('sr-') && !l.id.startsWith('place-') && !l.id.startsWith('home-'))?.id
  if (firstLabel) return firstLabel
  if (map.getLayer('place-glow')) return 'place-glow'
  if (map.getLayer('place-dot')) return 'place-dot'
  if (map.getLayer('home-dot')) return 'home-dot'
  if (map.getLayer('severe-warn-fill')) return 'severe-warn-fill'
  return undefined
}

function dropFrame(map: MapLibreMap, state: RadarBufState, url: string) {
  const f = state.layers.get(url)
  if (!f) return
  try {
    if (map.getLayer(f.lyr)) map.removeLayer(f.lyr)
    if (map.getSource(f.src)) map.removeSource(f.src)
  } catch {
    /* ignore */
  }
  state.layers.delete(url)
  if (state.url === url) state.url = null
}

function resetRadarBufs(map: MapLibreMap, state: RadarBufState) {
  for (const url of [...state.layers.keys()]) dropFrame(map, state, url)
  state.url = null
}

function waitForSource(map: MapLibreMap, sourceId: string, ms = 900): Promise<void> {
  try {
    if (map.isSourceLoaded(sourceId)) return Promise.resolve()
  } catch {
    /* continue */
  }
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      map.off('sourcedata', onData)
      window.clearTimeout(t)
      resolve()
    }
    const onData = (e: { sourceId?: string }) => {
      if (e.sourceId !== sourceId) return
      try {
        if (map.isSourceLoaded(sourceId)) finish()
      } catch {
        finish()
      }
    }
    map.on('sourcedata', onData)
    const t = window.setTimeout(finish, ms)
  })
}

function frameLoaded(map: MapLibreMap, state: RadarBufState, url: string): boolean {
  const f = state.layers.get(url)
  if (!f) return false
  try {
    return map.isSourceLoaded(f.src)
  } catch {
    return false
  }
}

/** Add a hidden layer for a frame (or reuse it), oldest unused frames dropped past the cap */
function ensureFrame(map: MapLibreMap, state: RadarBufState, url: string, tileSize: number, maxzoom: number): FrameLayer | null {
  const have = state.layers.get(url)
  if (have && map.getLayer(have.lyr)) {
    have.used = performance.now()
    return have
  }
  if (have) state.layers.delete(url)
  if (state.layers.size >= MAX_FRAME_LAYERS) {
    const victims = [...state.layers.values()].filter((f) => f.url !== state.url).sort((a, b) => a.used - b.used)
    for (const v of victims.slice(0, state.layers.size - MAX_FRAME_LAYERS + 1)) dropFrame(map, state, v.url)
  }
  const n = ++state.seq
  const f: FrameLayer = { src: `solara-radar-src-${n}`, lyr: `solara-radar-lyr-${n}`, url, used: performance.now() }
  try {
    map.addSource(f.src, { type: 'raster', tiles: [url], tileSize, maxzoom, attribution: 'Radar' })
    map.addLayer(
      {
        id: f.lyr,
        type: 'raster',
        source: f.src,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        paint: {
          'raster-opacity': 0,
          'raster-fade-duration': 0,
          'raster-resampling': 'linear',
          'raster-opacity-transition': { duration: 0, delay: 0 },
        } as any,
      },
      radarBeforeId(map),
    )
  } catch (e) {
    console.warn('[radar] add frame', e)
    return null
  }
  state.layers.set(url, f)
  return f
}

/** Keep only these frames (plus the one on screen) */
function retainFrames(map: MapLibreMap, state: RadarBufState, keep: Set<string>) {
  for (const url of [...state.layers.keys()]) if (!keep.has(url) && url !== state.url) dropFrame(map, state, url)
}

function setLayerOpacity(map: MapLibreMap, lyr: string, opacity: number, fadeMs: number) {
  if (!map.getLayer(lyr)) return
  map.setPaintProperty(lyr, 'raster-opacity-transition', { duration: Math.max(0, fadeMs), delay: 0 })
  map.setPaintProperty(lyr, 'raster-opacity', opacity)
}

function setBufOpacity(map: MapLibreMap, state: RadarBufState, opacity: number) {
  const f = state.url ? state.layers.get(state.url) : null
  if (f) setLayerOpacity(map, f.lyr, opacity, 0)
}

/**
 * Show one frame: make sure its layer exists, wait (briefly) for its tiles, then let MapLibre
 * crossfade it in on the GPU while the previous frame fades out.
 */
async function showRadarFrame(
  map: MapLibreMap,
  state: RadarBufState,
  tileUrl: string | null,
  opacity: number,
  tileSize: number,
  maxzoom: number,
  fadeMs: number,
  stale: () => boolean,
  waitMs = 900,
) {
  if (!tileUrl) {
    resetRadarBufs(map, state)
    return
  }
  if (state.url === tileUrl && state.layers.get(tileUrl) && map.getLayer(state.layers.get(tileUrl)!.lyr)) {
    setBufOpacity(map, state, opacity)
    return
  }
  const f = ensureFrame(map, state, tileUrl, tileSize, maxzoom)
  if (!f) return
  await waitForSource(map, f.src, waitMs)
  if (stale() || !map.getLayer(f.lyr)) return
  const prev = state.url ? state.layers.get(state.url) : null
  const first = !prev
  setLayerOpacity(map, f.lyr, opacity, first ? 0 : fadeMs)
  if (prev && prev.lyr !== f.lyr) setLayerOpacity(map, prev.lyr, 0, fadeMs)
  // Anything else still visible (after quick scrubs) goes straight to hidden
  for (const other of state.layers.values()) {
    if (other !== f && other !== prev) setLayerOpacity(map, other.lyr, 0, 0)
  }
  state.url = tileUrl
  if (!first && fadeMs > 0) await sleep(fadeMs, stale)
}

function upsertPlacePin(
  map: MapLibreMap,
  ML: MapLibreNS,
  marker: maplibregl.Marker | null,
  lon: number,
  lat: number,
  placeName: string,
): maplibregl.Marker {
  if (marker) {
    marker.setLngLat([lon, lat])
    marker.getElement().title = placeName
    marker.getElement().setAttribute('aria-label', placeName)
    return marker
  }
  const el = document.createElement('div')
  el.className = 'sr-pin'
  el.title = placeName
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', placeName)
  el.innerHTML =
    '<span class="sr-pin-head"></span><span class="sr-pin-point"></span><span class="sr-pin-pulse"></span>'
  return new ML.Marker({ element: el, anchor: 'bottom' }).setLngLat([lon, lat]).addTo(map)
}

function upsertGeoJson(
  map: MapLibreMap,
  sourceId: string,
  layerId: string,
  data: GeoJSON.FeatureCollection,
  kind: 'fill' | 'circle',
  paint: Record<string, unknown>,
) {
  if (!map.isStyleLoaded()) return
  const existing = map.getSource(sourceId) as GeoJSONSource | undefined
  if (existing) {
    existing.setData(data)
    return
  }
  map.addSource(sourceId, { type: 'geojson', data })
  if (kind === 'fill') {
    map.addLayer({
      id: layerId,
      type: 'fill',
      source: sourceId,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      paint: paint as any,
    })
    map.addLayer({
      id: `${layerId}-line`,
      type: 'line',
      source: sourceId,
      paint: {
        'line-color': '#f87171',
        'line-width': 1.5,
        'line-opacity': 0.85,
      },
    })
  } else {
    map.addLayer({
      id: layerId,
      type: 'circle',
      source: sourceId,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      paint: paint as any,
    })
  }
}

function removeOverlay(map: MapLibreMap, sourceId: string, layerId: string) {
  try {
    if (map.getLayer(`${layerId}-line`)) map.removeLayer(`${layerId}-line`)
    if (map.getLayer(layerId)) map.removeLayer(layerId)
    if (map.getSource(sourceId)) map.removeSource(sourceId)
  } catch {
    /* ignore */
  }
}

function upsertLine(
  map: MapLibreMap,
  sourceId: string,
  layerId: string,
  data: GeoJSON.FeatureCollection,
  paint: Record<string, unknown>,
) {
  if (!map.isStyleLoaded()) return
  const existing = map.getSource(sourceId) as GeoJSONSource | undefined
  if (existing) {
    existing.setData(data)
    return
  }
  map.addSource(sourceId, { type: 'geojson', data })
  map.addLayer({
    id: layerId,
    type: 'line',
    source: sourceId,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    paint: paint as any,
  })
}

export function SolaraRadar({
  lat,
  lon,
  placeName,
  units: _units,
  severeMode = false,
  mapId = 'solara-radar',
  pageMode = false,
  chaserOverlays = false,
  initialSource,
  focusRequest = null,
  homeLocation = null,
  peek = false,
  chrome = 'classic',
  countryCode = null,
}: SolaraRadarProps) {
  const living = chrome === 'living' && !peek
  void _units
  const { te } = useI18n()
  const lite = useMemo(() => isConstrainedDevice(), [])
  const hd = !lite
  const mapboxToken = useMemo(() => getMapboxToken(), [])

  const wrapRef = useRef<HTMLElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const mapReadyRef = useRef(false)
  const basemapInitRef = useRef(true)
  const wantPlay = useRef(peek)
  const tileUrlRef = useRef<string | null>(null)
  const opacityRef = useRef(0.84)
  const bufRef = useRef<RadarBufState>(newRadarBufs())
  const applyBusyRef = useRef(false)
  const frameIdxRef = useRef(0)
  const playingRef = useRef(false)
  const desiredRef = useRef<{
    url: string | null
    opacity: number
    tileSize: number
    maxzoom: number
  }>({
    url: null,
    opacity: 0.84,
    tileSize: 256,
    maxzoom: 7,
  })
  const markerRef = useRef<maplibregl.Marker | null>(null)
  const mlRef = useRef<MapLibreNS | null>(null)

  const [product, setProduct] = useState<RadarSourceId>(
    () => initialSource ?? defaultSourceForLocation(lat, lon, countryCode),
  )
  const [frames, setFrames] = useState<RadarFrame[]>([])
  const [frameIdx, setFrameIdx] = useState(0)
  const [playing, setPlaying] = useState(peek)
  const [speed, setSpeed] = useState<SpeedKey>(lite ? 'slow' : 'normal')
  const [opacity, setOpacity] = useState(0.84)
  const [basemap, setBasemap] = useState<BasemapId>('dark')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rvHost, setRvHost] = useState('https://tilecache.rainviewer.com')
  const [fullscreen, setFullscreen] = useState(false)
  const [inView, setInView] = useState(true)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)
  const [showFires, setShowFires] = useState(false)
  const [showWarn, setShowWarn] = useState(chaserOverlays || severeMode)
  const [showReports, setShowReports] = useState(chaserOverlays || severeMode)
  const [showVel, setShowVel] = useState(false)
  const [showTracks, setShowTracks] = useState(chaserOverlays || severeMode)
  const [warming, setWarming] = useState(false)
  const [loadProgress, setLoadProgress] = useState<{ ready: number; total: number } | null>(null)

  const meta = getSourceMeta(product)
  const frame = frames[frameIdx] ?? null
  const tileSize = hd ? 512 : 256
  const radarMaxZ = radarNativeMaxZoom(product, frame)

  const tileUrl = useMemo(
    () => primaryTileUrl(product, frame, rvHost, { hd }),
    [product, frame, rvHost, hd],
  )
  tileUrlRef.current = tileUrl
  opacityRef.current = opacity
  frameIdxRef.current = frameIdx
  playingRef.current = playing

  // Visibility
  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      ([e]) => setInView(e.isIntersecting && e.intersectionRatio > 0.08),
      { threshold: [0, 0.08, 0.4] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Create map once — wait for a real box so MapLibre does not boot at 0×0
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let cancelled = false
    let map: MapLibreMap | null = null
    let ro: ResizeObserver | null = null
    const stage = el.parentElement

    const bumpSize = (m: MapLibreMap) => {
      try {
        m.resize()
      } catch {
        /* ignore */
      }
    }

    const start = async () => {
      await waitForBox(el)
      if (cancelled) return

      let ML: MapLibreNS
      try {
        ML = getMapLibre()
      } catch (e) {
        setMapError(e instanceof Error ? e.message : 'Map engine failed')
        return
      }

      try {
        map = new ML.Map({
          container: el,
          style: buildBasemapStyle('dark', mapboxToken),
          center: [lon, lat],
          zoom: pageMode ? 6.2 : 7.1,
          minZoom: 1,
          maxZoom: 18,
          attributionControl: { compact: true },
          maxPitch: 0,
          dragRotate: false,
          pitchWithRotate: false,
          fadeDuration: 0,
          renderWorldCopies: true,
        })
      } catch (e) {
        setMapError(e instanceof Error ? e.message : 'Could not start the map')
        return
      }

      if (cancelled) {
        map.remove()
        return
      }

      map.addControl(new ML.NavigationControl({ showCompass: false }), 'top-right')
      mapRef.current = map
      mlRef.current = ML
      setMapError(null)

      const onReady = () => {
        if (cancelled || !map) return
        mapReadyRef.current = true
        setMapReady(true)
        bumpSize(map)
        markerRef.current = upsertPlacePin(map, ML, markerRef.current, lon, lat, placeName)
        bufRef.current = newRadarBufs()
        void showRadarFrame(
          map,
          bufRef.current,
          tileUrlRef.current,
          opacityRef.current,
          tileSize,
          radarNativeMaxZoom(product, null),
          0,
          () => false,
        )
      }

      if (map.loaded()) onReady()
      else map.once('load', onReady)
      map.once('idle', () => {
        if (map && !mapReadyRef.current) onReady()
        else if (map) bumpSize(map)
      })

      ro =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => {
              if (map) bumpSize(map)
            })
          : null
      ro?.observe(el)
      if (stage && stage !== el) ro?.observe(stage)

      map.on('error', (e) => {
        console.warn('[radar] map error', e?.error || e)
      })

      window.requestAnimationFrame(() => map && bumpSize(map))
      window.setTimeout(() => map && bumpSize(map), 120)
      window.setTimeout(() => map && bumpSize(map), 400)
    }

    void start()

    return () => {
      cancelled = true
      ro?.disconnect()
      mapReadyRef.current = false
      try {
        markerRef.current?.remove()
      } catch {
        /* ignore */
      }
      markerRef.current = null
      try {
        map?.remove()
      } catch {
        /* ignore */
      }
      mapRef.current = null
      setMapReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- create once
  }, [])

  // Resize when layout changes — never skip just because IO said "out of view"
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const t = window.setTimeout(() => {
      try {
        map.resize()
      } catch {
        /* ignore */
      }
    }, 80)
    return () => window.clearTimeout(t)
  }, [inView, fullscreen, pageMode, mapReady])

  // Camera + place pin
  useEffect(() => {
    const map = mapRef.current
    const ML = mlRef.current
    if (!map || !ML || !mapReadyRef.current) return
    map.easeTo({ center: [lon, lat], duration: 500 })
    markerRef.current = upsertPlacePin(map, ML, markerRef.current, lon, lat, placeName)
  }, [lat, lon, placeName, mapReady])

  // Home marker
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const id = 'home-place'
    if (!homeLocation) {
      removeOverlay(map, id, 'home-dot')
      return
    }
    upsertGeoJson(
      map,
      id,
      'home-dot',
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: homeLocation.name || 'Home' },
            geometry: {
              type: 'Point',
              coordinates: [homeLocation.longitude, homeLocation.latitude],
            },
          },
        ],
      },
      'circle',
      {
        'circle-radius': 7,
        'circle-color': '#fbbf24',
        'circle-stroke-width': 2,
        'circle-stroke-color': '#0f172a',
      },
    )
  }, [homeLocation, mapReady])

  // Chase focus
  useEffect(() => {
    if (!focusRequest || !mapRef.current) return
    mapRef.current.flyTo({
      center: [focusRequest.lon, focusRequest.lat],
      zoom: focusRequest.zoom ?? 8,
      duration: 900,
    })
  }, [focusRequest])

  // Basemap change (skip first paint — map already created with dark)
  useEffect(() => {
    if (basemapInitRef.current) {
      basemapInitRef.current = false
      return
    }
    const map = mapRef.current
    if (!map) return
    mapReadyRef.current = false
    setMapReady(false)
    map.setStyle(buildBasemapStyle(basemap, mapboxToken))
    map.once('style.load', () => {
      mapReadyRef.current = true
      setMapReady(true)
      map.resize()
      bufRef.current = newRadarBufs()
      applyBusyRef.current = false
      if (mlRef.current) {
        markerRef.current = upsertPlacePin(
          map,
          mlRef.current,
          markerRef.current,
          lon,
          lat,
          placeName,
        )
      }
      void showRadarFrame(
        map,
        bufRef.current,
        tileUrlRef.current,
        opacityRef.current,
        tileSize,
        radarNativeMaxZoom(product, null),
        0,
        () => false,
      )
    })
  }, [basemap, mapboxToken, tileSize, placeName, lat, lon])

  // Auto product when place changes
  useEffect(() => {
    setProduct((prev) => {
      if (
        prev === 'storm_chaser' ||
        prev === 'global_loop' ||
        prev === 'mapbox_radar' ||
        prev === 'eccc_radar' ||
        prev === 'eccc_snow' ||
        prev === 'us_nexrad_loop'
      ) {
        return initialSource ?? defaultSourceForLocation(lat, lon, countryCode)
      }
      return prev
    })
  }, [lat, lon, initialSource, countryCode])

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const needsRv =
        product === 'global_loop' ||
        product === 'mapbox_radar' ||
        (product === 'storm_chaser' &&
          !isCanadaRadarRegion(lat, lon) &&
          !isNexradMosaicRegion(lat, lon)) ||
        // storm_chaser in US uses IEM but also RV for labels — always warm host for global fallback
        product === 'storm_chaser'

      if (needsRv) {
        try {
          const maps = await fetchRainViewerMaps()
          setRvHost(maps.host || 'https://tilecache.rainviewer.com')
        } catch {
          /* ECCC/IEM may still work */
        }
      }

      const next = await loadFrames(product, { lite, lat, lon })
      if (!next.length) throw new Error(te('radar.noFrames'))
      setFrames(next)
      setFrameIdx(Math.max(0, next.length - 1))
    } catch (e) {
      setFrames([])
      setError(e instanceof Error ? e.message : te('radar.failed'))
    } finally {
      setLoading(false)
    }
  }, [product, lite, lat, lon, te])

  useEffect(() => {
    void reload()
  }, [reload])

  // Periodic refresh
  useEffect(() => {
    const mins = playing ? (lite ? 5 : 4) : lite ? 12 : 8
    const id = window.setInterval(() => {
      if (document.hidden || !inView) return
      void reload()
    }, mins * 60_000)
    return () => window.clearInterval(id)
  }, [reload, playing, lite, inView])

  // New source / HD: drop the old source's hidden frames so they stop loading tiles
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReadyRef.current) return
    retainFrames(map, bufRef.current, new Set())
  }, [product, hd])

  // Quietly load the loop in the background while the map is on screen, so Play starts right away
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || playing || !inView || frames.length < 2) return
    const t = window.setTimeout(() => {
      if (document.hidden || playingRef.current) return
      const buf = bufRef.current
      const urls = loopIndices(frames.length)
        .map((i) => primaryTileUrl(product, frames[i], rvHost, { hd }))
        .filter((u): u is string => Boolean(u))
      for (const u of urls) ensureFrame(map, buf, u, tileSize, radarMaxZ)
    }, 1800)
    return () => window.clearTimeout(t)
  }, [mapReady, playing, inView, frames, product, rvHost, hd, tileSize, radarMaxZ])

  // Scrub / first paint — play loop owns swaps while animating
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || playing) return
    desiredRef.current = { url: tileUrl, opacity, tileSize, maxzoom: radarMaxZ }

    const pump = async () => {
      if (applyBusyRef.current) return
      applyBusyRef.current = true
      try {
        while (true) {
          const want = desiredRef.current
          await showRadarFrame(
            map,
            bufRef.current,
            want.url,
            want.opacity,
            want.tileSize,
            want.maxzoom,
            90,
            () => desiredRef.current.url !== want.url,
          )
          if (desiredRef.current.url === want.url && bufRef.current.url !== want.url) {
            break
          }
          if (
            desiredRef.current.url === want.url &&
            desiredRef.current.opacity === want.opacity
          ) {
            break
          }
        }
      } finally {
        applyBusyRef.current = false
        if (bufRef.current.url !== desiredRef.current.url) {
          void pump()
        }
      }
    }
    void pump()
  }, [tileUrl, opacity, tileSize, radarMaxZ, mapReady, playing])

  // Playback: wait for the next tiles, then ease-in/out crossfade. Never advance early.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    if (!(playing && inView && !document.hidden && frames.length > 1)) return

    let cancelled = false
    const stale = () => cancelled || !playingRef.current

    const run = async () => {
      // Loop at most 16 frames, evenly spaced and always ending on the latest
      const idxs = loopIndices(frames.length)
      const urls = idxs.map((i) => primaryTileUrl(product, frames[i], rvHost, { hd }))
      const buf = bufRef.current
      retainFrames(map, buf, new Set(urls.filter((u): u is string => Boolean(u))))
      for (const u of urls) if (u) ensureFrame(map, buf, u, tileSize, radarMaxZ)

      // Let every frame load before the first pass so playback never shows half-drawn tiles
      setWarming(true)
      const t0 = performance.now()
      while (!stale()) {
        const ready = urls.filter((u) => u && frameLoaded(map, buf, u)).length
        setLoadProgress({ ready, total: urls.length })
        const waited = performance.now() - t0
        if (ready >= urls.length || (waited > 6000 && ready >= Math.ceil(urls.length / 2)) || waited > 12000) break
        await sleep(150, stale)
      }
      setWarming(false)
      if (stale()) return

      // Start from the frame on screen (or the oldest)
      let k = Math.max(0, idxs.findIndex((i) => i >= frameIdxRef.current))
      if (idxs[k] === frameIdxRef.current && k === idxs.length - 1) k = -1
      while (!stale()) {
        k = (k + 1) % idxs.length
        const url = urls[k]
        const fade = FADE_MS[speed]
        const isLatest = k === idxs.length - 1
        // Pause a beat on "now" so the loop reads clearly
        const hold = isLatest ? HOLD_MS[speed] * 3 : HOLD_MS[speed]
        const t1 = performance.now()
        await showRadarFrame(map, buf, url, opacityRef.current, tileSize, radarMaxZ, fade, stale, 2500)
        if (stale()) return
        frameIdxRef.current = idxs[k]
        setFrameIdx(idxs[k])
        const used = performance.now() - t1
        await sleep(Math.max(40, hold - used), stale)
      }
    }
    void run()
    return () => {
      cancelled = true
      setWarming(false)
    }
  }, [playing, inView, mapReady, frames, speed, product, rvHost, hd, tileSize, radarMaxZ])

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) setPlaying(false)
      else if (wantPlay.current && inView) setPlaying(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [inView])

  // Overlays
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    let cancelled = false

    const run = async () => {
      if (showWarn) {
        try {
          const warns = await fetchStormWarnings()
          if (cancelled || !mapRef.current) return
          const fc: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: warns
              .filter((w) => w.geometry)
              .slice(0, 200)
              .map((w) => ({
                type: 'Feature' as const,
                properties: { label: w.label },
                geometry: w.geometry as GeoJSON.Geometry,
              })),
          }
          upsertGeoJson(map, 'severe-warn', 'severe-warn-fill', fc, 'fill', {
            'fill-color': '#f87171',
            'fill-opacity': 0.16,
          })
        } catch {
          /* soft */
        }
      } else {
        removeOverlay(map, 'severe-warn', 'severe-warn-fill')
      }

      if (showReports) {
        try {
          const reports = await fetchSpcStormReports()
          if (cancelled || !mapRef.current) return
          const near = reports.filter(
            (r) => Math.abs(r.lat - lat) < 6 && Math.abs(r.lon - lon) < 6,
          )
          const fc: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: near.map((r: StormReport) => ({
              type: 'Feature' as const,
              properties: { kind: r.kind },
              geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
            })),
          }
          upsertGeoJson(map, 'severe-reports', 'severe-reports-dot', fc, 'circle', {
            'circle-radius': 5,
            'circle-color': '#fbbf24',
            'circle-stroke-width': 1,
            'circle-stroke-color': '#0f172a',
          })
        } catch {
          /* soft */
        }
      } else {
        removeOverlay(map, 'severe-reports', 'severe-reports-dot')
      }

      if (showVel) {
        const near = nearestNexrad(lat, lon, 450)
        try {
          if (map.getLayer('sr-vel-lyr')) map.removeLayer('sr-vel-lyr')
          if (map.getSource('sr-vel-src')) map.removeSource('sr-vel-src')
        } catch {
          /* ignore */
        }
        if (near) {
          try {
            map.addSource('sr-vel-src', {
              type: 'raster',
              tiles: [velocityTileUrl(near.site.id, 'n0s')],
              tileSize: 256,
              maxzoom: 9,
              attribution: 'Velocity © IEM / NWS',
            })
            map.addLayer({
              id: 'sr-vel-lyr',
              type: 'raster',
              source: 'sr-vel-src',
              paint: {
                'raster-opacity': 0.72,
                'raster-fade-duration': 0,
                'raster-resampling': 'linear',
              },
            })
          } catch {
            /* soft */
          }
        }
      } else {
        try {
          if (map.getLayer('sr-vel-lyr')) map.removeLayer('sr-vel-lyr')
          if (map.getSource('sr-vel-src')) map.removeSource('sr-vel-src')
        } catch {
          /* ignore */
        }
      }

      if (showTracks) {
        try {
          const cells = await fetchNexradStormTracks()
          if (cancelled || !mapRef.current) return
          const near = cells.filter(
            (c) => Math.abs(c.lat - lat) < 6 && Math.abs(c.lon - lon) < 6,
          )
          const dots: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: near.map((c) => ({
              type: 'Feature' as const,
              properties: { id: c.id, dbz: c.maxDbz },
              geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
            })),
          }
          const lines: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: near
              .filter((c) => c.drct != null && c.sknt != null && c.sknt > 2)
              .map((c) => {
                const [tLat, tLon] = stormMotionTip(c.lat, c.lon, c.drct as number, c.sknt as number)
                return {
                  type: 'Feature' as const,
                  properties: { id: c.id },
                  geometry: {
                    type: 'LineString' as const,
                    coordinates: [
                      [c.lon, c.lat],
                      [tLon, tLat],
                    ],
                  },
                }
              }),
          }
          upsertGeoJson(map, 'storm-tracks', 'storm-tracks-dot', dots, 'circle', {
            'circle-radius': 5,
            'circle-color': '#f472b6',
            'circle-stroke-width': 1,
            'circle-stroke-color': '#0f172a',
          })
          upsertLine(map, 'storm-tracks-vec', 'storm-tracks-line', lines, {
            'line-color': '#f9a8d4',
            'line-width': 2,
            'line-opacity': 0.85,
          })
        } catch {
          /* soft */
        }
      } else {
        removeOverlay(map, 'storm-tracks', 'storm-tracks-dot')
        removeOverlay(map, 'storm-tracks-vec', 'storm-tracks-line')
      }

      if (showFires) {
        try {
          const fires = await fetchFiresNear(lat, lon, 3.5, 200)
          if (cancelled || !mapRef.current) return
          const fc: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: fires
              .filter((f: FireHotspot) => Number.isFinite(f.lat) && Number.isFinite(f.lon))
              .map((f) => ({
                type: 'Feature' as const,
                properties: { bright: f.brightness },
                geometry: { type: 'Point', coordinates: [f.lon, f.lat] },
              })),
          }
          upsertGeoJson(map, 'firms-fires', 'firms-fires-dot', fc, 'circle', {
            'circle-radius': 4,
            'circle-color': '#fb923c',
            'circle-opacity': 0.85,
            'circle-stroke-width': 0.5,
            'circle-stroke-color': '#7c2d12',
          })
        } catch {
          /* soft */
        }
      } else {
        removeOverlay(map, 'firms-fires', 'firms-fires-dot')
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [showWarn, showReports, showFires, showVel, showTracks, lat, lon, mapReady])

  const togglePlay = () => {
    setPlaying((p) => {
      const next = !p
      wantPlay.current = next
      return next
    })
  }

  const timeLabel = frame
    ? formatRadarTime(frame.time)
    : loading
      ? te('radar.loadingName', { name: meta.name })
      : '—'

  return (
    <section
      ref={(n) => {
        wrapRef.current = n
      }}
      className={`panel radar-panel solara-radar ${pageMode ? 'is-page radar-page-mode' : 'is-compact radar-compact'} ${fullscreen ? 'is-fullscreen' : ''} ${peek ? 'is-peek' : ''} ${living ? 'rx-living' : ''}`}
      id={mapId}
    >
      <div className="sr-stage">
        <div
          ref={containerRef}
          className="sr-map"
          role="img"
          aria-label={`Radar for ${placeName}`}
        />

        {!living && (
        <div className="sr-legend" aria-hidden>
          <div className="sr-legend-bar" />
          <div className="sr-legend-row">
            <span>{te('radar.light')}</span>
            <span>{te('radar.severe')}</span>
          </div>
        </div>
        )}

        {warming && playing && (
          <div className="sr-status" role="status">
            <div className="spinner" />
            <span>
              {te('radar.warming')}
              {loadProgress && loadProgress.total > 1 ? ` ${loadProgress.ready}/${loadProgress.total}` : ''}
            </span>
          </div>
        )}
        {(loading || !mapReady) && !error && !mapError && !warming && (
          <div className="sr-status" role="status">
            <div className="spinner" />
            <span>{te('radar.loadingName', { name: meta.name })}</span>
          </div>
        )}
        {(error || mapError) && !loading && (
          <div className="sr-status is-error" role="alert">
            <span>{mapError || error}</span>
            <button type="button" className="primary-btn" onClick={() => void reload()}>
              Retry
            </button>
          </div>
        )}
      </div>

      {living && (
        <RadarChrome
          frames={frames}
          frameIdx={frameIdx}
          onScrub={(i) => {
            wantPlay.current = false
            setPlaying(false)
            setFrameIdx(i)
          }}
          playing={playing}
          onTogglePlay={togglePlay}
          speed={speed}
          onSpeed={setSpeed}
          product={product}
          onProduct={setProduct}
          productName={meta.name}
          basemap={basemap}
          onBasemap={setBasemap}
          opacity={opacity}
          onOpacity={setOpacity}
          hd={hd}
          loading={loading}
          overlays={[
            { id: 'warn', label: 'Warnings & watches', hint: 'Official alert areas', on: showWarn, toggle: () => setShowWarn((v) => !v) },
            { id: 'reports', label: 'Storm reports', hint: 'Hail, wind and tornado reports', on: showReports, toggle: () => setShowReports((v) => !v) },
            { id: 'tracks', label: 'Storm tracks', hint: 'Where storm cells are heading', on: showTracks, toggle: () => setShowTracks((v) => !v) },
            { id: 'vel', label: 'Doppler velocity', hint: 'Wind toward / away from the nearest radar (US)', on: showVel, toggle: () => setShowVel((v) => !v) },
            { id: 'fires', label: 'Fire hotspots', hint: 'NASA satellite fire detections', on: showFires, toggle: () => setShowFires((v) => !v) },
          ]}
        />
      )}

      {!peek && !living && (
      <div className="sr-dock">
        <div className="sr-row sr-row-main">
          <div className="sr-time">
            {timeLabel}
            {frames.length > 0 && (
              <em>
                {frameIdx + 1}/{frames.length}
              </em>
            )}
            {hd && (
              <span className="sr-hd-badge" style={{ marginLeft: '0.4rem' }}>
                HD
              </span>
            )}
          </div>
          <div className="sr-row">
            <button
              type="button"
              className="chip-btn"
              onClick={togglePlay}
              disabled={frames.length < 2}
            >
              {playing ? te('radar.pause') : te('radar.play')}
            </button>
            <select
              className="sr-product"
              value={speed}
              onChange={(e) => setSpeed(e.target.value as SpeedKey)}
              aria-label={te('radar.speed')}
            >
              <option value="slow">{te('radar.slow')}</option>
              <option value="normal">{te('radar.normal')}</option>
              <option value="fast">{te('radar.fast')}</option>
            </select>
            <button
              type="button"
              className="chip-btn"
              onClick={() => setFullscreen((f) => !f)}
            >
              {fullscreen ? te('radar.exitFullscreen') : te('radar.fullscreen')}
            </button>
          </div>
        </div>

        <input
          className="sr-scrub"
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={frameIdx}
          disabled={!frames.length}
          onChange={(e) => {
            wantPlay.current = false
            setPlaying(false)
            setFrameIdx(Number(e.target.value))
          }}
          aria-label={te('radar.timeline')}
        />

        <div className="sr-row">
          <select
            className="sr-product"
            value={product}
            onChange={(e) => setProduct(e.target.value as RadarSourceId)}
            aria-label={te('common.source')}
          >
            {RADAR_SOURCES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="sr-product"
            value={basemap}
            onChange={(e) => setBasemap(e.target.value as BasemapId)}
            aria-label={te('radar.basemap')}
          >
            <option value="dark">{te('radar.basemapDark')}</option>
            <option value="street">{te('radar.basemapStreet')}</option>
            <option value="sat">{te('radar.basemapSat')}</option>
          </select>
          <label
            className="chip-btn"
            style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}
          >
            <span>{te('common.opacity')}</span>
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              style={{ width: '4.5rem' }}
            />
          </label>
        </div>

        <div className="sr-layers" role="group" aria-label={te('radar.overlays')}>
          <button
            type="button"
            className={`chip-btn ${showWarn ? 'is-on' : ''}`}
            onClick={() => setShowWarn((v) => !v)}
          >
            {te('radar.warnWatch')}
          </button>
          <button
            type="button"
            className={`chip-btn ${showReports ? 'is-on' : ''}`}
            onClick={() => setShowReports((v) => !v)}
          >
            {te('radar.reports')}
          </button>
          <button
            type="button"
            className={`chip-btn ${showTracks ? 'is-on' : ''}`}
            onClick={() => setShowTracks((v) => !v)}
            title={te('radar.titleTracks')}
          >
            {te('radar.tracks')}
          </button>
          <button
            type="button"
            className={`chip-btn ${showVel ? 'is-on' : ''}`}
            onClick={() => setShowVel((v) => !v)}
            title={te('radar.titleVelocity')}
          >
            {te('radar.velocity')}
          </button>
          <button
            type="button"
            className={`chip-btn ${showFires ? 'is-on' : ''}`}
            onClick={() => setShowFires((v) => !v)}
          >
            {te('radar.fires')}
          </button>
        </div>
      </div>
      )}
    </section>
  )
}

export default SolaraRadar
