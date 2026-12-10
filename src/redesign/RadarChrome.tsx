import { useEffect, useState } from 'react'
import { RADAR_SOURCES, type RadarFrame, type RadarSourceId } from '../api/radar'
import { Icon } from './icons'
import './solara-radar2.css'

type SpeedKey = 'slow' | 'normal' | 'fast'
type BasemapId = 'dark' | 'street' | 'sat'

export interface RadarChromeProps {
  frames: RadarFrame[]
  frameIdx: number
  onScrub: (i: number) => void
  playing: boolean
  onTogglePlay: () => void
  speed: SpeedKey
  onSpeed: (s: SpeedKey) => void
  product: RadarSourceId
  onProduct: (p: RadarSourceId) => void
  productName: string
  basemap: BasemapId
  onBasemap: (b: BasemapId) => void
  opacity: number
  onOpacity: (v: number) => void
  hd: boolean
  loading: boolean
  overlays: { id: string; label: string; hint?: string; on: boolean; toggle: () => void }[]
}

const SPEEDS: { k: SpeedKey; label: string }[] = [
  { k: 'slow', label: '0.5×' },
  { k: 'normal', label: '1×' },
  { k: 'fast', label: '2×' },
]

function clock(unix: number) {
  return new Date(unix * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

function relative(unix: number) {
  const mins = Math.round((unix * 1000 - Date.now()) / 60000)
  if (Math.abs(mins) <= 4) return 'Now'
  if (mins < 0) return mins > -60 ? `${-mins} min ago` : `${Math.round(-mins / 60)} h ago`
  return `In ${mins} min · forecast`
}

/** Living-sky radar controls: floating layers button, glass timeline, layers sheet. */
export function RadarChrome(p: RadarChromeProps) {
  const [layersOpen, setLayersOpen] = useState(false)
  const frame = p.frames[p.frameIdx] ?? null
  const first = p.frames[0]
  const last = p.frames[p.frames.length - 1]
  const nowSec = Date.now() / 1000
  // Where "now" sits on the track (only when the loop includes forecast frames)
  const nowPct =
    first && last && last.time > nowSec + 300 && last.time > first.time
      ? ((nowSec - first.time) / (last.time - first.time)) * 100
      : null
  const progress = p.frames.length > 1 ? (p.frameIdx / (p.frames.length - 1)) * 100 : 0

  useEffect(() => {
    if (!layersOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setLayersOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [layersOpen])

  const nextSpeed = () => {
    const i = SPEEDS.findIndex((s) => s.k === p.speed)
    p.onSpeed(SPEEDS[(i + 1) % SPEEDS.length].k)
  }

  return (
    <>
      <button type="button" className="rx-layers-btn sx-glass" onClick={() => setLayersOpen(true)} aria-label="Radar layers and map style">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l9 5-9 5-9-5z" />
          <path d="M3 13l9 5 9-5" />
        </svg>
      </button>

      <section className="rx-timeline" aria-label="Radar timeline">
        <div className="rx-top">
          <button
            type="button"
            className="rx-play"
            onClick={p.onTogglePlay}
            disabled={p.frames.length < 2}
            aria-label={p.playing ? 'Pause radar loop' : 'Play radar loop'}
          >
            {p.playing ? (
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor" /></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" /></svg>
            )}
          </button>
          <div className="rx-when" aria-live="off">
            <span className="rx-clock">{frame ? clock(frame.time) : p.loading ? 'Loading…' : '—'}</span>
            <span className="rx-sub">
              {frame ? relative(frame.time) : ' '}
              {' · '}
              {p.productName}
              {p.hd ? ' · HD' : ''}
            </span>
          </div>
          <button type="button" className="rx-speed" onClick={nextSpeed} aria-label={`Loop speed ${SPEEDS.find((s) => s.k === p.speed)?.label}. Tap to change.`}>
            {SPEEDS.find((s) => s.k === p.speed)?.label}
          </button>
        </div>

        <div className="rx-track" style={{ ['--rx-progress' as string]: `${progress}%` }}>
          {nowPct != null && nowPct > 0 && nowPct < 100 && <span className="rx-now-tick" style={{ left: `${nowPct}%` }} />}
          <input
            type="range"
            min={0}
            max={Math.max(0, p.frames.length - 1)}
            value={p.frameIdx}
            disabled={!p.frames.length}
            onChange={(e) => p.onScrub(Number(e.target.value))}
            aria-label="Radar time"
            aria-valuetext={frame ? `${clock(frame.time)}, ${relative(frame.time)}` : undefined}
          />
        </div>
        <div className="rx-ends">
          <span>{first ? clock(first.time) : ''}</span>
          <span className="rx-legend" aria-label="Precipitation intensity, light to heavy">
            <span>Light</span>
            <span className="rx-legend-bar" />
            <span>Heavy</span>
          </span>
          <span>{last ? clock(last.time) : ''}</span>
        </div>
      </section>

      {layersOpen && (
        <div className="sx-sheet-wrap" role="dialog" aria-modal="true" aria-label="Radar layers">
          <button type="button" className="sx-sheet-scrim" aria-label="Close" onClick={() => setLayersOpen(false)} />
          <div className="sx-sheet">
            <div className="sx-sheet-head">
              <h2>Layers</h2>
              <button type="button" className="sx-round" aria-label="Close layers" onClick={() => setLayersOpen(false)}>
                <Icon.close />
              </button>
            </div>
            <div className="sx-sheet-body">
              <p className="sx-label">Map style</p>
              <div className="rx-styles" role="radiogroup" aria-label="Map style">
                {(
                  [
                    ['dark', 'Dark'],
                    ['street', 'Streets'],
                    ['sat', 'Satellite'],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={p.basemap === k} className={`rx-style rx-style-${k}`} onClick={() => p.onBasemap(k)}>
                    <span className="rx-style-thumb" />
                    {label}
                  </button>
                ))}
              </div>

              <p className="sx-label">On the map</p>
              {p.overlays.map((o) => (
                <button key={o.id} type="button" role="switch" aria-checked={o.on} className="rx-switch-row" onClick={o.toggle}>
                  <span className="rx-switch-text">
                    <span>{o.label}</span>
                    {o.hint && <small>{o.hint}</small>}
                  </span>
                  <span className="rx-switch" aria-hidden="true" />
                </button>
              ))}

              <p className="sx-label">Radar opacity</p>
              <label className="rx-opacity">
                <span className="sx-sr">Radar opacity</span>
                <input type="range" min={0.35} max={1} step={0.05} value={p.opacity} onChange={(e) => p.onOpacity(Number(e.target.value))} />
                <span>{Math.round(p.opacity * 100)}%</span>
              </label>

              <p className="sx-label">Radar source</p>
              {RADAR_SOURCES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={p.product === s.id} className="rx-source" onClick={() => p.onProduct(s.id)}>
                  <span className="rx-radio" aria-hidden="true" />
                  <span className="rx-switch-text">
                    <span>{s.name}</span>
                    <small>{s.desc}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
