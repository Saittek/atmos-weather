/**
 * A thin landscape strip under the temperature: grain elevators and fields on the Prairies and
 * Great Plains, rolling hills and trees elsewhere. Colours follow the season and the time of day.
 */
import { useEffect, useId, useState } from 'react'
import { rnd } from '../scene'
import type { SunPhase } from './sunPhase'

export type Season = 'winter' | 'spring' | 'summer' | 'harvest' | 'lateFall'

export function seasonFor(lat: number, month: number, tempC: number): Season {
  // Flip the calendar for the southern hemisphere
  const m = lat < 0 ? ((month + 5) % 12) + 1 : month
  const snowy = Math.abs(lat) >= 38
  if (snowy && (m === 12 || m === 1 || m === 2)) return 'winter'
  if (snowy && (m === 11 || m === 3) && tempC <= 1) return 'winter'
  if (snowy && m === 4 && tempC <= -3) return 'winter'
  if (m >= 4 && m <= 6) return 'spring'
  if (m === 7) return 'summer'
  if (m >= 8 && m <= 10) return 'harvest'
  if (m === 11 || m === 12 || m <= 3) return snowy ? 'lateFall' : m <= 3 ? 'spring' : 'lateFall'
  return 'summer'
}

export function isPlains(lat: number, lon: number): boolean {
  return (lat >= 48.5 && lat <= 60 && lon >= -120 && lon <= -95) || (lat >= 36 && lat <= 48.5 && lon >= -104 && lon <= -94)
}

const FIELDS: Record<Season, [string, string]> = {
  winter: ['#eef3fa', '#c9d6e8'],
  spring: ['#6aa84f', '#4b7f3a'],
  summer: ['#88a83c', '#5f8530'],
  harvest: ['#d8b35a', '#b38d3c'],
  lateFall: ['#8a7a5a', '#6a5d45'],
}

function shade(phase: SunPhase): { sil: string; dim: number; glow: string | null } {
  switch (phase) {
    case 'night':
      return { sil: '#03050c', dim: 0.72, glow: null }
    case 'dusk':
      return { sil: '#120b1c', dim: 0.5, glow: 'rgba(255,120,90,0.35)' }
    case 'golden':
      return { sil: '#2a1a1c', dim: 0.12, glow: 'rgba(255,190,110,0.45)' }
    case 'dawn':
      return { sil: '#1c1428', dim: 0.38, glow: 'rgba(255,160,180,0.35)' }
    case 'morning':
      return { sil: '#1b2538', dim: 0.08, glow: 'rgba(255,220,170,0.25)' }
    default:
      return { sil: '#16223a', dim: 0, glow: null }
  }
}

/* ---------- Silhouette pieces (viewBox 0 0 400 80, ground at y=58) ---------- */

function Elevator({ x, s = 1 }: { x: number; s?: number }) {
  // Classic Prairie wooden elevator: tall body, peaked cupola, sloped annex
  const w = 16 * s
  const h = 34 * s
  const g = 58
  return (
    <path
      d={`M${x} ${g} V${g - h} L${x + w * 0.2} ${g - h - 3 * s} H${x + w * 0.3} V${g - h - 10 * s} L${x + w * 0.5} ${g - h - 14 * s} L${x + w * 0.7} ${g - h - 10 * s} V${g - h - 3 * s} H${x + w * 0.8} L${x + w} ${g - h} V${g}
         M${x + w} ${g} V${g - h * 0.55} L${x + w * 1.55} ${g - h * 0.4} V${g} Z
         M${x - w * 0.35} ${g} V${g - h * 0.3} H${x} V${g} Z`}
    />
  )
}

function Farm({ x }: { x: number }) {
  const g = 58
  const trees = Array.from({ length: 9 }, (_, i) => {
    const tx = x - 26 + i * 6.5
    const r = 4 + rnd(i, 21) * 3
    return <circle key={i} cx={tx} cy={g - r - 1} r={r} />
  })
  return (
    <g>
      {trees}
      {/* house + barn */}
      <path d={`M${x + 34} ${g} V${g - 7} L${x + 39} ${g - 12} L${x + 44} ${g - 7} V${g} Z M${x + 48} ${g} V${g - 9} L${x + 51} ${g - 14} H${x + 59} L${x + 62} ${g - 9} V${g} Z`} />
    </g>
  )
}

function PowerLine({ y = 58, width }: { y?: number; width: number }) {
  const poles = Array.from({ length: Math.ceil(width / 98) + 1 }, (_, i) => 20 + i * 98)
  return (
    <g>
      {poles.map((px) => (
        <path key={px} d={`M${px} ${y} V${y - 20} M${px - 4} ${y - 18} H${px + 4}`} strokeWidth={1.2} stroke="currentColor" fill="none" />
      ))}
      {poles.slice(0, -1).map((px, i) => (
        <path key={i} d={`M${px} ${y - 18} Q${px + 49} ${y - 12} ${poles[i + 1]} ${y - 18}`} strokeWidth={0.5} stroke="currentColor" fill="none" opacity={0.7} />
      ))}
    </g>
  )
}

function Hills({ width }: { width: number }) {
  return <path transform={`scale(${width / 400} 1)`} d="M0 60 C 40 44, 80 46, 120 54 S 200 40, 250 50 S 340 42, 400 52 V80 H0 Z" />
}

function Treeline({ width }: { width: number }) {
  const trees = Array.from({ length: Math.ceil(width / 12) + 1 }, (_, i) => {
    const x = i * 12 + rnd(i, 31) * 6
    const h = 10 + rnd(i, 32) * 14
    const base = 56 - Math.sin(i / 3) * 2
    return rnd(i, 33) < 0.6 ? (
      <path key={i} d={`M${x} ${base} L${x + 4} ${base - h} L${x + 8} ${base} Z`} />
    ) : (
      <circle key={i} cx={x + 4} cy={base - h / 2} r={h / 2.2} />
    )
  })
  return <g>{trees}</g>
}

export function Horizon({
  lat,
  lon,
  season,
  phase,
  heat,
}: {
  lat: number
  lon: number
  season: Season
  phase: SunPhase
  heat: boolean
}) {
  const id = useId().replace(/:/g, '')
  const plains = isPlains(lat, lon)
  // Wide screens get a wider scene instead of a zoomed-in one
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1024)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const on = () => setWide(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  const W = wide ? 1300 : 400
  const [f1, f2] = FIELDS[season]
  const { sil, dim, glow } = shade(phase)
  return (
    <div className={`sx-horizon${heat ? ' is-hot' : ''}`} aria-hidden="true">
      <svg viewBox={`0 0 ${W} 80`} preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
        <defs>
          <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={f1} />
            <stop offset="1" stopColor={f2} />
          </linearGradient>
          {glow && (
            <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="rgba(0,0,0,0)" />
              <stop offset="0.7" stopColor={glow} />
              <stop offset="1" stopColor="rgba(0,0,0,0)" />
            </linearGradient>
          )}
          {heat && (
            <filter id={`h${id}`} x="-5%" y="-20%" width="110%" height="140%">
              <feTurbulence type="fractalNoise" baseFrequency="0.02 0.18" numOctaves={1} seed={3}>
                <animate attributeName="baseFrequency" dur="6s" values="0.02 0.18;0.024 0.22;0.02 0.18" repeatCount="indefinite" />
              </feTurbulence>
              <feDisplacementMap in="SourceGraphic" scale={2.4} />
            </filter>
          )}
        </defs>
        {glow && <rect x="0" y="20" width={W} height="40" fill={`url(#g${id})`} />}
        <g filter={heat ? `url(#h${id})` : undefined}>
          {!plains && (
            <g fill={sil} opacity={0.5}>
              <Hills width={W} />
            </g>
          )}
          {/* Fields with furrows */}
          <rect x="0" y="57" width={W} height="23" fill={`url(#f${id})`} />
          <g stroke={season === 'winter' ? 'rgba(150,170,200,0.45)' : 'rgba(0,0,0,0.12)'} strokeWidth={0.6}>
            {Array.from({ length: 6 }, (_, i) => (
              <line key={i} x1="0" x2={W} y1={60 + i * 3.6} y2={60 + i * 3.6} />
            ))}
          </g>
          {dim > 0 && <rect x="0" y="57" width={W} height="23" fill="#050814" opacity={dim} />}
          <g fill={sil} color={sil}>
            {plains ? (
              <>
                <PowerLine width={W} />
                <Farm x={W * 0.17} />
                {wide && <Farm x={W * 0.48} />}
                <Elevator x={W * 0.655} s={1.05} />
                <Elevator x={W * 0.655 + 28} s={0.8} />
                {wide && <Elevator x={W * 0.88} s={0.9} />}
                <path d={`M${W * 0.82} 58 h${W * 0.18} v-1.2 h-${W * 0.18} z`} />
              </>
            ) : (
              <Treeline width={W} />
            )}
          </g>
        </g>
      </svg>
    </div>
  )
}
