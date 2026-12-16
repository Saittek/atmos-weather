/**
 * A thin landscape strip under the temperature: a city skyline in big cities, grain elevators and
 * fields on the Prairies and Great Plains, rolling hills and trees elsewhere. Colours follow the
 * season and the time of day; city windows light up after dark. A small church with a cross stands
 * on it all year. On holidays it picks up a small touch (lights, pumpkins, eggs, a flag, the church
 * lit up) and fireworks can go up from behind it.
 */
import { useEffect, useId, useState } from 'react'
import { rnd } from '../scene'
import { Fireworks } from './Feel'
import { Church, type ChurchLight } from './Church'
import { HolidayDecor } from './HolidayDecor'
import type { HolidayId, Rgb } from './holidays'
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

/* ---------- City skyline ---------- */

interface Bldg {
  x: number
  w: number
  h: number
  roof: 'flat' | 'spire' | 'step' | 'antenna'
}

function skyline(width: number, seed: number, minH: number, maxH: number, minW: number, maxW: number, gap: number): Bldg[] {
  const out: Bldg[] = []
  let x = -4
  let i = 0
  while (x < width + 4) {
    const w = minW + rnd(i, seed) * (maxW - minW)
    // Taller towers cluster toward the middle-right, like a downtown core
    const core = Math.exp(-(((x / width - 0.62) / 0.22) ** 2))
    const h = minH + (rnd(i, seed + 1) * 0.6 + core * 0.55) * (maxH - minH)
    const r = rnd(i, seed + 2)
    out.push({ x, w, h: Math.min(maxH, h), roof: r < 0.12 ? 'spire' : r < 0.26 ? 'antenna' : r < 0.4 ? 'step' : 'flat' })
    x += w + rnd(i, seed + 3) * gap
    i++
  }
  return out
}

function bldgPath(b: Bldg, g = 58): string {
  const top = g - b.h
  const { x, w } = b
  if (b.roof === 'spire') return `M${x} ${g}V${top}H${x + w * 0.35}L${x + w / 2} ${top - 7}L${x + w * 0.65} ${top}H${x + w}V${g}Z`
  if (b.roof === 'step') return `M${x} ${g}V${top + 3}H${x + w * 0.2}V${top}H${x + w * 0.8}V${top + 3}H${x + w}V${g}Z`
  if (b.roof === 'antenna') return `M${x} ${g}V${top}H${x + w * 0.48}V${top - 6}H${x + w * 0.52}V${top}H${x + w}V${g}Z`
  return `M${x} ${g}V${top}H${x + w}V${g}Z`
}

function City({ width, phase, season, tropical }: { width: number; phase: SunPhase; season: Season; tropical: boolean }) {
  const dark = phase === 'night' || phase === 'dusk'
  const dawn = phase === 'dawn'
  const back = skyline(width, 51, 18, 50, 9, 20, 2)
  const front = skyline(width, 71, 10, 40, 10, 22, 5)
  const tallest = [...front].sort((a, b) => b.h - a.h).slice(0, 2)
  const windows: { x: number; y: number; lit: boolean; tw: boolean }[] = []
  front.forEach((b, bi) => {
    const cols = Math.max(1, Math.floor((b.w - 3) / 4))
    const rows = Math.max(1, Math.floor((b.h - 5) / 4.6))
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const k = bi * 997 + r * 31 + c
        const on = rnd(k, 81) < (dark ? 0.42 : dawn ? 0.22 : 0.0)
        windows.push({ x: b.x + 2 + c * 4, y: 58 - b.h + 4 + r * 4.6, lit: on, tw: on && rnd(k, 82) < 0.04 })
      }
  })
  const bare = season === 'winter' || season === 'lateFall'
  const treeCol = dark ? '#0b1222' : season === 'harvest' ? '#c98a3c' : '#3f8f5a'
  return (
    <g>
      {/* far skyline, a touch lighter */}
      <g opacity={0.5}>
        {back.map((b, i) => (
          <path key={i} d={bldgPath(b)} />
        ))}
      </g>
      {front.map((b, i) => (
        <path key={i} d={bldgPath(b)} />
      ))}
      {/* windows: glass glints by day, warm lights after dark */}
      <g>
        {windows.map((wd, i) =>
          wd.lit ? (
            <rect key={i} x={wd.x} y={wd.y} width="1.7" height="2.3" fill="#ffd98a" opacity={0.9} className={wd.tw ? 'sx-city-tw' : undefined} style={wd.tw ? { animationDelay: `${(i % 7) * 0.6}s` } : undefined} />
          ) : !dark && i % 3 === 0 ? (
            <rect key={i} x={wd.x} y={wd.y} width="1.7" height="2.3" fill="rgba(200,220,255,0.18)" />
          ) : null,
        )}
      </g>
      {/* blinking aviation lights on the tallest towers at night */}
      {dark &&
        tallest.map((b, i) => (
          <circle key={i} cx={b.x + b.w / 2} cy={58 - b.h - (b.roof === 'spire' ? 7 : b.roof === 'antenna' ? 6 : 0)} r="1.1" fill="#ff4d4d" className="sx-city-beacon" style={{ animationDelay: `${i * 0.7}s` }} />
        ))}
      {/* street trees along the front (palms where it's warm) */}
      {Array.from({ length: Math.ceil(width / 46) }, (_, i) => {
        const x = 18 + i * 46 + rnd(i, 91) * 10
        return tropical ? (
          <g key={i} stroke="#0d1424" strokeWidth="1.2" fill="none" strokeLinecap="round">
            <path d={`M${x} 60 Q${x + 1.5} 52 ${x + 0.5} 45`} />
            <path d={`M${x + 0.5} 45 q-5 -1 -8 3 M${x + 0.5} 45 q5 -1 8 3 M${x + 0.5} 45 q-3 -4 -7 -3 M${x + 0.5} 45 q3 -4 7 -3`} stroke="#1e5a3c" strokeWidth="1.6" />
          </g>
        ) : bare ? (
          <path
            key={i}
            d={`M${x} 60V52 M${x} 56l-3 -3 M${x} 55l3 -3.5 M${x} 53l-2 -2.5 M${x} 52.5l2 -2`}
            stroke={dark ? '#0b1222' : '#2a2433'}
            strokeWidth="0.8"
            strokeLinecap="round"
            fill="none"
          />
        ) : (
          <g key={i}>
            <rect x={x - 0.5} y="55" width="1" height="5" fill="#2a2018" />
            <circle cx={x} cy="53.5" r="3.2" fill={treeCol} />
          </g>
        )
      })}
    </g>
  )
}

export function Horizon({
  lat,
  lon,
  season,
  phase,
  heat,
  urban = false,
  holiday = null,
  fireworks = null,
  big = false,
}: {
  lat: number
  lon: number
  season: Season
  phase: SunPhase
  heat: boolean
  /** Big city (100k+ people): skyline instead of farmland */
  urban?: boolean
  /** A holiday touch on the horizon */
  holiday?: HolidayId | null
  /** Fireworks going up from behind the horizon, in these colours */
  fireworks?: Rgb[] | null
  /** Christmas Eve and Christmas Day: extra lights */
  big?: boolean
}) {
  const id = useId().replace(/:/g, '')
  const plains = !urban && isPlains(lat, lon)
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
  const dark = phase === 'night' || phase === 'dusk'
  const churchLight: ChurchLight = holiday === 'christmas' ? (big ? 'christmasBig' : 'christmas') : holiday === 'easter' ? 'easter' : 'none'
  // Where the church stands: between the farm and the elevators, at the edge of downtown, or by the trees
  const churchX = urban ? W * 0.1 : plains ? (wide ? W * 0.38 : W * 0.45) : W * 0.62
  const cityTop = (() => {
    if (!urban || !(holiday === 'canada' || holiday === 'july4' || (holiday === 'christmas' && big))) return undefined
    const b = skyline(W, 71, 10, 40, 10, 22, 5).reduce((a, c) => (c.h > a.h ? c : a))
    return holiday === 'christmas' ? { x: b.x + b.w / 2, y: 58 - b.h - 1, w: b.w } : { x: b.x + b.w * 0.3, y: 58 - b.h }
  })()
  return (
    <div className="sx-horizon-wrap">
      {fireworks && <Fireworks colors={fireworks} day={!dark} />}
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
            {!plains && !urban && (
              <g fill={sil} opacity={0.5}>
                <Hills width={W} />
              </g>
            )}
            {urban ? (
              <>
                {/* street level: snow in winter, otherwise pavement with lane markings */}
                <rect x="0" y="57" width={W} height="23" fill={season === 'winter' ? `url(#f${id})` : '#4f586b'} />
                <line x1="0" x2={W} y1="66" y2="66" stroke={season === 'winter' ? 'rgba(150,170,200,0.5)' : 'rgba(245,196,81,0.6)'} strokeWidth="0.8" strokeDasharray="6 5" />
              </>
            ) : (
              <>
                {/* Fields with furrows */}
                <rect x="0" y="57" width={W} height="23" fill={`url(#f${id})`} />
                <g stroke={season === 'winter' ? 'rgba(150,170,200,0.45)' : 'rgba(0,0,0,0.12)'} strokeWidth={0.6}>
                  {Array.from({ length: 6 }, (_, i) => (
                    <line key={i} x1="0" x2={W} y1={60 + i * 3.6} y2={60 + i * 3.6} />
                  ))}
                </g>
              </>
            )}
            {dim > 0 && <rect x="0" y="57" width={W} height="23" fill="#050814" opacity={dim} />}
            <g fill={sil} color={sil}>
              {urban ? (
                <City width={W} phase={phase} season={season} tropical={Math.abs(lat) < 32} />
              ) : plains ? (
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
              {holiday && (
                <HolidayDecor
                  holiday={holiday}
                  layout={urban ? 'city' : plains ? 'plains' : 'trees'}
                  width={W}
                  wide={wide}
                  dark={dark}
                  bare={season === 'winter' || season === 'lateFall'}
                  cityTop={cityTop}
                  big={big}
                />
              )}
              {/* the church stands in front of the wires and lights */}
              <Church x={churchX} dark={dark} light={churchLight} />
            </g>
          </g>
        </svg>
      </div>
    </div>
  )
}
