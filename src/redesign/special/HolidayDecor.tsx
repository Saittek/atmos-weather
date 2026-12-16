/**
 * Holiday touches on the horizon strip (viewBox units, ground at y=58): Christmas lights on the power
 * lines, roofs and street trees; jack-o'-lanterns by the house on Halloween; Easter eggs in the grass
 * and blossoms on the trees; a flag by the farmhouse or on the tallest tower for Canada Day and the
 * Fourth of July. Kept small on purpose.
 */
import { rnd } from '../scene'
import type { HolidayId } from './holidays'

export type Layout = 'plains' | 'city' | 'trees'

const G = 58
const BULBS = ['#ff4d4d', '#3ddc84', '#ffd24d', '#4da3ff', '#ff8af0']

/** Points along a sagging wire from (x1, y1) to (x2, y2) */
export function sag(x1: number, y1: number, x2: number, y2: number, dip: number, step: number): [number, number][] {
  const n = Math.max(2, Math.round(Math.abs(x2 - x1) / step))
  const cx = (x1 + x2) / 2
  const cy = (y1 + y2) / 2 + dip * 2
  return Array.from({ length: n - 1 }, (_, i) => {
    const t = (i + 1) / n
    const u = 1 - t
    return [u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]
  })
}

export function Bulbs({ pts, dark, wire, seed = 0 }: { pts: [number, number][]; dark: boolean; wire?: string; seed?: number }) {
  return (
    <g className={dark ? 'sx-bulbs is-dark' : 'sx-bulbs'}>
      {wire && <path d={wire} fill="none" stroke="rgba(10,14,24,0.55)" strokeWidth="0.35" />}
      {pts.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y + 0.9}
          r={dark ? 0.95 : 0.8}
          fill={BULBS[(i + seed) % BULBS.length]}
          className={dark && i % 3 === 0 ? 'sx-bulb-tw' : undefined}
          style={dark && i % 3 === 0 ? { animationDelay: `${((i * 0.41) % 2.4).toFixed(2)}s` } : undefined}
        />
      ))}
    </g>
  )
}

function wirePath(x1: number, y1: number, x2: number, y2: number, dip: number) {
  return `M${x1} ${y1} Q${(x1 + x2) / 2} ${(y1 + y2) / 2 + dip * 2} ${x2} ${y2}`
}

/** A little decorated spruce with a star on top */
function XmasTree({ x, h, dark }: { x: number; h: number; dark: boolean }) {
  const w = h * 0.62
  const top = G - h
  const tiers = `M${x} ${top} L${x + w * 0.32} ${top + h * 0.36} H${x + w * 0.2} L${x + w * 0.42} ${top + h * 0.66} H${x + w * 0.3} L${x + w / 2} ${G - 2} H${x - w / 2} L${x - w * 0.3} ${top + h * 0.66} H${x - w * 0.42} L${x - w * 0.2} ${top + h * 0.36} H${x - w * 0.32} Z`
  const lights: [number, number][] = [0.3, 0.5, 0.68, 0.84].flatMap((f, row) => {
    const half = w * f * 0.42
    return [-1, -0.33, 0.33, 1].slice(0, row + 2).map((k): [number, number] => [x + half * k * (row === 0 ? 0.6 : 0.85), top + h * f - 0.6])
  })
  return (
    <g>
      <path d={`M${x - 0.6} ${G} V${G - 2.5} H${x + 0.6} V${G} Z`} />
      <path d={tiers} fill={dark ? '#0a1a14' : '#1d4a32'} />
      <Bulbs pts={lights} dark={dark} seed={2} />
      <path
        className={dark ? 'sx-star-top is-dark' : 'sx-star-top'}
        d={`M${x} ${top - 2.6} l.75 1.6 1.75.2 -1.3 1.2 .35 1.75 -1.55 -.9 -1.55 .9 .35 -1.75 -1.3 -1.2 1.75 -.2Z`}
        fill="#ffd54d"
      />
    </g>
  )
}

/** Strands of lights fanned down from a peak, like the lit trees on Prairie elevators and towers */
function LightTree({ peakX, peakY, baseY, half, dark }: { peakX: number; peakY: number; baseY: number; half: number; dark: boolean }) {
  const strands = [-1, -0.5, 0, 0.5, 1]
  const pts = strands.flatMap((k) => sag(peakX, peakY, peakX + half * k, baseY, 0, 2.6))
  return (
    <g>
      <Bulbs pts={pts} dark={dark} seed={4} />
      <path
        className={dark ? 'sx-star-top is-dark' : 'sx-star-top'}
        d={`M${peakX} ${peakY - 3.4} l.9 1.9 2.1 .25 -1.55 1.45 .42 2.1 -1.87 -1.08 -1.87 1.08 .42 -2.1 -1.55 -1.45 2.1 -.25Z`}
        fill="#ffd54d"
      />
    </g>
  )
}

function Pumpkin({ x, s = 1, dark }: { x: number; s?: number; dark: boolean }) {
  const rx = 3.4 * s
  const ry = 2.6 * s
  const cy = G - ry
  return (
    <g>
      {dark && <circle cx={x} cy={cy} r={7 * s} fill="url(#sx-pumpkin-glow)" />}
      <ellipse cx={x} cy={cy} rx={rx} ry={ry} fill={dark ? '#b8560f' : '#f08a24'} />
      <path d={`M${x - rx * 0.35} ${cy - ry} Q${x} ${cy - ry * 0.7} ${x + rx * 0.35} ${cy - ry} M${x} ${cy - ry * 0.95} V${cy + ry}`} stroke="rgba(120,50,0,0.45)" strokeWidth={0.35 * s} fill="none" />
      <rect x={x - 0.35 * s} y={cy - ry - 1.2 * s} width={0.7 * s} height={1.3 * s} fill="#3c5a1e" />
      {/* face: glows after dark */}
      <path
        d={`M${x - 1.6 * s} ${cy - 0.3 * s} l${0.6 * s} ${-0.9 * s} ${0.6 * s} ${0.9 * s}Z M${x + 0.4 * s} ${cy - 0.3 * s} l${0.6 * s} ${-0.9 * s} ${0.6 * s} ${0.9 * s}Z M${x - 1.7 * s} ${cy + 0.6 * s} q${1.7 * s} ${1.3 * s} ${3.4 * s} 0 l${-0.6 * s} ${0.2 * s} ${-0.5 * s} ${-0.4 * s} ${-0.6 * s} ${0.5 * s} ${-0.6 * s} ${-0.5 * s} ${-0.5 * s} ${0.4 * s}Z`}
        fill={dark ? '#ffd24d' : '#4a2205'}
      />
    </g>
  )
}

const EGGS = ['#f7b8d2', '#b9e2ff', '#fff1a8', '#c8f0c0', '#dcc6ff']

function Eggs({ xs }: { xs: number[] }) {
  return (
    <g>
      {xs.map((x, i) => {
        const y = G + 1.6 + rnd(i, 61) * 2.4
        const c = EGGS[i % EGGS.length]
        return (
          <g key={i} transform={`rotate(${(rnd(i, 62) * 30 - 15).toFixed(0)} ${x} ${y})`}>
            <ellipse cx={x} cy={y} rx="1.9" ry="2.5" fill={c} />
            <path d={`M${x - 1.8} ${y + 0.2} q.9 -.7 1.8 0 t1.8 0`} stroke="rgba(255,255,255,0.9)" strokeWidth="0.45" fill="none" />
          </g>
        )
      })}
    </g>
  )
}

function Flag({ x, base, kind, pole = 22 }: { x: number; base: number; kind: 'canada' | 'july4'; pole?: number }) {
  const top = base - pole
  const w = 11
  const h = 6.4
  return (
    <g>
      <path d={`M${x} ${base} V${top - 0.6}`} stroke="currentColor" strokeWidth="0.7" />
      <g transform={`translate(${x + 0.3} ${top})`}>
        <g className="sx-flag">
          {kind === 'canada' ? (
            <>
              <rect width={w} height={h} fill="#fff" />
              <rect width={w / 4} height={h} fill="#e3242b" />
              <rect x={(w * 3) / 4} width={w / 4} height={h} fill="#e3242b" />
              <path
                d="M5.5 1.1l.45 .9 .75 -.35 -.25 1.2 .75 -.15 -.25 .7 .7 .3 -1.25 .95 .1 .55 -.95 -.15 V5.4 h-.1 V5.05 l-.95 .15 .1 -.55 -1.25 -.95 .7 -.3 -.25 -.7 .75 .15 -.25 -1.2 .75 .35Z"
                fill="#e3242b"
              />
            </>
          ) : (
            <>
              {Array.from({ length: 7 }, (_, i) => (
                <rect key={i} y={(i * h) / 7} width={w} height={h / 7 + 0.02} fill={i % 2 ? '#fff' : '#c8102e'} />
              ))}
              <rect width={w * 0.42} height={(h * 4) / 7} fill="#1f3a93" />
              {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={0.75 + c * 1.5} cy={0.6 + r * 1.1} r="0.22" fill="#fff" />))}
            </>
          )}
        </g>
      </g>
    </g>
  )
}

/* ---------- Layout anchors (must match the silhouettes in Horizon.tsx) ---------- */

function farmTrees(x: number) {
  return Array.from({ length: 9 }, (_, i) => {
    const r = 4 + rnd(i, 21) * 3
    return { cx: x - 26 + i * 6.5, cy: G - r - 1, r }
  })
}

function streetTrees(width: number) {
  return Array.from({ length: Math.ceil(width / 46) }, (_, i) => 18 + i * 46 + rnd(i, 91) * 10)
}

function roundTrees(width: number) {
  const out: { cx: number; cy: number; r: number }[] = []
  for (let i = 0; i < Math.ceil(width / 12) + 1; i++) {
    if (rnd(i, 33) < 0.6) continue
    const x = i * 12 + rnd(i, 31) * 6
    const h = 10 + rnd(i, 32) * 14
    const base = 56 - Math.sin(i / 3) * 2
    out.push({ cx: x + 4, cy: base - h / 2, r: h / 2.2 })
  }
  return out
}

function Blossoms({ trees }: { trees: { cx: number; cy: number; r: number }[] }) {
  return (
    <g>
      {trees.flatMap((t, ti) =>
        Array.from({ length: 5 }, (_, j) => {
          const a = rnd(ti * 7 + j, 71) * Math.PI * 2
          const d = rnd(ti * 7 + j, 72) * t.r * 0.75
          return <circle key={`${ti}-${j}`} cx={t.cx + Math.cos(a) * d} cy={t.cy + Math.sin(a) * d} r="0.9" fill={j % 2 ? '#ffd6e8' : '#ff9fc6'} />
        }),
      )}
    </g>
  )
}

export function HolidayDecor({
  holiday,
  layout,
  width: W,
  wide,
  dark,
  bare,
  cityTop,
  big = false,
}: {
  holiday: HolidayId
  layout: Layout
  width: number
  wide: boolean
  dark: boolean
  /** Bare winter trees: no blossoms */
  bare: boolean
  /** City: the tallest front tower, for the flag and the Christmas Eve lights */
  cityTop?: { x: number; y: number; w?: number }
  /** Christmas Eve and Christmas Day: extra lights */
  big?: boolean
}) {
  const farms = layout === 'plains' ? [W * 0.17, ...(wide ? [W * 0.48] : [])] : []
  const glow = (
    <defs>
      <radialGradient id="sx-pumpkin-glow">
        <stop offset="0" stopColor="rgba(255,170,60,0.55)" />
        <stop offset="1" stopColor="rgba(255,170,60,0)" />
      </radialGradient>
    </defs>
  )

  if (holiday === 'christmas') {
    if (layout === 'plains') {
      const poles = Array.from({ length: Math.ceil(W / 98) + 1 }, (_, i) => 20 + i * 98)
      return (
        <g>
          {poles.slice(0, -1).map((px, i) => (
            <Bulbs key={i} pts={sag(px, 40, poles[i + 1], 40, 3, 7)} dark={dark} seed={i} />
          ))}
          {farms.map((x) => (
            <g key={x}>
              {/* lights along the farmhouse roof */}
              <Bulbs pts={[...sag(x + 34, G - 7, x + 39, G - 12, 0, 1.6), [x + 39, G - 12.6], ...sag(x + 39, G - 12, x + 44, G - 7, 0, 1.6)]} dark={dark} seed={1} />
              {big && <Bulbs pts={[...sag(x + 48, G - 9, x + 51, G - 14, 0, 1.6), ...sag(x + 51, G - 14, x + 59, G - 14, 0, 1.6), ...sag(x + 59, G - 14, x + 62, G - 9, 0, 1.6)]} dark={dark} seed={3} />}
              <XmasTree x={x + 68} h={15} dark={dark} />
            </g>
          ))}
          {/* Christmas Eve and Day: a tree of lights strung down the big elevator, with a star on top */}
          {big && <LightTree peakX={W * 0.655 + 8.4} peakY={7.6} baseY={G - 5} half={11} dark={dark} />}
        </g>
      )
    }
    if (layout === 'city') {
      const xs = streetTrees(W)
      return (
        <g>
          {xs.slice(0, -1).map((x, i) => (
            <Bulbs key={i} pts={sag(x, 51, xs[i + 1], 51, 2.6, 4.5)} wire={wirePath(x, 51, xs[i + 1], 51, 2.6)} dark={dark} seed={i} />
          ))}
          <XmasTree x={W * 0.31} h={22} dark={dark} />
          {big && cityTop && <LightTree peakX={cityTop.x} peakY={cityTop.y} baseY={Math.min(G - 4, cityTop.y + 26)} half={Math.max(5, (cityTop.w ?? 12) / 2 + 1)} dark={dark} />}
        </g>
      )
    }
    const segs = Math.ceil(W / 70)
    return (
      <g>
        {Array.from({ length: segs }, (_, i) => (
          <Bulbs key={i} pts={sag(i * 70, 47, (i + 1) * 70, 47, 3, 5)} wire={wirePath(i * 70, 47, (i + 1) * 70, 47, 3)} dark={dark} seed={i} />
        ))}
        <XmasTree x={W * 0.5} h={20} dark={dark} />
        {big && <XmasTree x={W * 0.22} h={16} dark={dark} />}
        {big && <XmasTree x={W * 0.8} h={17} dark={dark} />}
      </g>
    )
  }

  if (holiday === 'halloween') {
    const spots =
      layout === 'plains' ? farms.flatMap((x) => [x + 46, x + 31]) : layout === 'city' ? [W * 0.27, W * 0.29, W * 0.7] : [W * 0.3, W * 0.325, W * 0.72]
    return (
      <g>
        {glow}
        {spots.map((x, i) => (
          <Pumpkin key={i} x={x} s={i % 2 ? 0.75 : 1} dark={dark} />
        ))}
      </g>
    )
  }

  if (holiday === 'easter') {
    const n = wide ? 14 : 6
    const xs = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * W + (rnd(i, 63) - 0.5) * (W / n) * 0.6)
    const trees = layout === 'plains' ? farms.flatMap(farmTrees) : layout === 'trees' ? roundTrees(W) : streetTrees(W).map((cx) => ({ cx, cy: 53.5, r: 3.2 }))
    return (
      <g>
        {!bare && <Blossoms trees={trees} />}
        <g opacity={dark ? 0.55 : 1}>
          <Eggs xs={layout === 'city' ? streetTrees(W).map((x) => x + 3) : xs} />
        </g>
      </g>
    )
  }

  if (holiday === 'canada' || holiday === 'july4') {
    if (layout === 'city' && cityTop) return <Flag x={cityTop.x} base={cityTop.y} kind={holiday} pole={10} />
    if (layout === 'plains') return <>{farms.slice(0, 1).map((x) => <Flag key={x} x={x + 68} base={G} kind={holiday} />)}</>
    return <Flag x={W * 0.42} base={G} kind={holiday} />
  }

  return null
}
