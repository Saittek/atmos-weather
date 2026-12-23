import type { CSSProperties, ReactNode } from 'react'

/**
 * The big 3D temperature. "Hot & cold" colours it by the actual temperature (icy blue → white
 * around zero → gold → hot orange) with frost on top below zero; otherwise it's white. Both are
 * extruded: solid depth stepping down behind the number. Colours go by °C whatever the units.
 */
const STOPS: [number, [number, number, number]][] = [
  [-30, [120, 190, 255]],
  [-10, [176, 222, 255]],
  [0, [232, 246, 255]],
  [12, [255, 226, 140]],
  [22, [255, 176, 70]],
  [35, [255, 104, 64]],
]
const NAVY = [30, 40, 70]

function colourFor(celsius: number): [number, number, number] {
  let i = 0
  while (i < STOPS.length - 2 && celsius > STOPS[i + 1][0]) i++
  const [t0, c0] = STOPS[i]
  const [t1, c1] = STOPS[i + 1]
  const k = Math.max(0, Math.min(1, (celsius - t0) / (t1 - t0)))
  return c0.map((v, j) => Math.round(v + (c1[j] - v) * k)) as [number, number, number]
}

const WHITE_DEPTH = ['#dfe6f1', '#cfd8e6', '#bfcadc', '#afbcd2', '#9faec7', '#8fa0bd', '#8092b3', '#7284a8']

export function bigTempStyle(celsius: number, coloured: boolean, depth = 8): CSSProperties {
  const scale = depth / 8
  if (!coloured) {
    const layers = WHITE_DEPTH.map((c, i) => `0 ${((i + 1) * scale).toFixed(1)}px 0 ${c}`).join(',')
    return { color: '#fff', textShadow: `${layers},0 ${10 * scale}px ${16 * scale}px rgba(0,0,0,.35),0 ${20 * scale}px ${34 * scale}px rgba(0,0,0,.22)` }
  }
  const c = colourFor(celsius)
  const shade = (f: number) => `rgb(${c.map((v, j) => Math.round(v * f + NAVY[j] * (1 - f))).join(',')})`
  const layers = Array.from({ length: 8 }, (_, i) => `0 ${((i + 1) * scale).toFixed(1)}px 0 ${shade(0.8 - i * 0.06)}`).join(',')
  return { color: `rgb(${c.join(',')})`, textShadow: `${layers},0 ${10 * scale}px ${16 * scale}px rgba(0,0,0,.35),0 ${20 * scale}px ${34 * scale}px rgba(0,0,0,.22)` }
}

export function BigTemp({
  celsius,
  coloured,
  className,
  depth,
  children,
}: {
  celsius: number
  coloured: boolean
  className: string
  depth?: number
  children: ReactNode
}) {
  const frost = coloured && celsius < 0
  return (
    <div className={`${className} sx-temp3d`} style={bigTempStyle(celsius, coloured, depth)}>
      {children}
      {frost && (
        <span className="sx-temp-frost" aria-hidden="true">
          {children}
        </span>
      )}
    </div>
  )
}
