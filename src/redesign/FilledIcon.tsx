import type { ReactNode } from 'react'
import { sceneFor } from './scene'

/* Colourful filled weather icons for the daily forecast rows. */

const SUN_C = '#F5C451'
const SUN_EDGE = '#D99A21'
const MOON_C = '#E4E1D4'
const CLOUD_C = '#F4F6FA'
const CLOUD_DARK = '#B8BFCC'

const Sun = ({ cx = 16, cy = 16, r = 6.5 }: { cx?: number; cy?: number; r?: number }) => (
  <g>
    <g stroke={SUN_EDGE} strokeWidth={1.8} strokeLinecap="round">
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4
        const r1 = r + 2.4
        const r2 = r + 5
        return (
          <line
            key={i}
            x1={cx + Math.cos(a) * r1}
            y1={cy + Math.sin(a) * r1}
            x2={cx + Math.cos(a) * r2}
            y2={cy + Math.sin(a) * r2}
          />
        )
      })}
    </g>
    <circle cx={cx} cy={cy} r={r} fill={SUN_C} stroke={SUN_EDGE} strokeWidth={1.4} />
    <circle cx={cx - r * 0.3} cy={cy - r * 0.3} r={r * 0.35} fill="#FBE29A" />
  </g>
)

const Moon = ({ x = 0, y = 0, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M19.5 22.5A9.5 9.5 0 1 1 13.2 5.3a7.6 7.6 0 0 0 6.3 17.2z"
    fill={MOON_C}
    stroke="#B9B4A2"
    strokeWidth={1.1}
  />
)

const Cloud = ({ x = 0, y = 0, s = 1, fill = CLOUD_C }: { x?: number; y?: number; s?: number; fill?: string }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M9 26h14.5a5 5 0 0 0 .6-10 7 7 0 0 0-13.3 1.6A4.3 4.3 0 0 0 9 26z"
    fill={fill}
    stroke="#C9D0DC"
    strokeWidth={0.9}
  />
)

const wrap = (size: number, label: string, children: ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={label}>
    {children}
  </svg>
)

export function FilledIcon({ code, night = false, size = 32 }: { code: number; night?: boolean; size?: number }) {
  const s = sceneFor(code, !night)
  switch (s) {
    case 'clear':
      return wrap(size, 'Sunny', <Sun />)
    case 'night':
      return wrap(size, 'Clear', <Moon x={2} y={1} />)
    case 'partly':
      return wrap(size, 'Partly cloudy', <><Sun cx={13} cy={12} r={5.5} /><Cloud x={4} y={3} s={0.9} /></>)
    case 'partlynight':
      return wrap(size, 'Partly cloudy', <><Moon x={-2} y={-2} s={0.95} /><Cloud x={5} y={3} s={0.85} /></>)
    case 'cloudy':
      return wrap(size, 'Cloudy', <><Cloud x={-3} y={-6} s={0.8} fill={CLOUD_DARK} /><Cloud x={0} y={-1} /></>)
    case 'fog':
      return wrap(
        size,
        code === 44 ? 'Smoke' : 'Fog',
        <><Cloud x={0} y={-6} fill={CLOUD_DARK} /><g stroke="#DDE2EA" strokeWidth={2.2} strokeLinecap="round"><path d="M6 23h20M9 27.5h15" /></g></>,
      )
    case 'snow':
    case 'heavysnow':
      return wrap(
        size,
        s === 'heavysnow' ? 'Heavy snow' : 'Snow',
        <><Cloud x={0} y={-6} /><g fill="#DCEBFF" stroke="#9FB8D8" strokeWidth={0.6}>
          <circle cx={11} cy={24} r={1.7} /><circle cx={17} cy={26.5} r={1.7} /><circle cx={23} cy={24} r={1.7} />
          {s === 'heavysnow' && <><circle cx={14} cy={29.5} r={1.5} /><circle cx={20} cy={29.5} r={1.5} /></>}
        </g></>,
      )
    case 'severe':
    case 'storm':
      return wrap(
        size,
        'Thunderstorms',
        <><Cloud x={0} y={-6} fill="#9AA3B4" /><path d="M17 19l-4 6h3.5l-2 5.5 6-7.5h-3.5l2-4z" fill={SUN_C} stroke={SUN_EDGE} strokeWidth={0.8} strokeLinejoin="round" /></>,
      )
    default: {
      const heavy = s === 'heavyrain'
      return wrap(
        size,
        heavy ? 'Heavy rain' : 'Rain',
        <><Cloud x={0} y={-6} fill={heavy ? '#C3CAD6' : CLOUD_C} /><g stroke="#5AA9F0" strokeWidth={2} strokeLinecap="round">
          <path d="M11 23l-1.4 3.5M17 23l-1.4 3.5M23 23l-1.4 3.5" />
          {heavy && <path d="M14 27.5l-1.2 3M20 27.5l-1.2 3" />}
        </g></>,
      )
    }
  }
}

/** Small white rain-cloud glyph used next to the chance of precipitation. */
export function PopIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7z" fill="#fff" />
      <path d="M8.5 17l-.8 2.2M12 17l-.8 2.2M15.5 17l-.8 2.2" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  )
}
