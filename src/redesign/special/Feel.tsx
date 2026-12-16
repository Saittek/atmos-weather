/**
 * "Weather you can feel": frost creeping in from the screen edges in bitter cold, raindrops
 * sliding down the glass while it rains, and holiday fireworks. All purely decorative.
 */
import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { rnd } from '../scene'
import { PARTY, type Rgb } from './holidays'

const f = (n: number, d = 1) => n.toFixed(d)

/* ---------- Frost ---------- */

/** One branching frost fern, grown from (x, y) toward `angle` */
function fern(seed: number, x: number, y: number, angle: number, len: number, depth: number, out: string[]) {
  const x2 = x + Math.cos(angle) * len
  const y2 = y + Math.sin(angle) * len
  out.push(`M${f(x)} ${f(y)}L${f(x2)} ${f(y2)}`)
  if (depth <= 0 || len < 5) return
  const n = 3
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1)
    const bx = x + (x2 - x) * t
    const by = y + (y2 - y) * t
    const spread = 0.55 + rnd(seed + i, depth) * 0.35
    const l = len * (0.42 - t * 0.18)
    fern(seed * 3 + i, bx, by, angle - spread, l, depth - 1, out)
    fern(seed * 5 + i, bx, by, angle + spread, l, depth - 1, out)
  }
  fern(seed * 7 + 1, x2, y2, angle + (rnd(seed, 9) - 0.5) * 0.5, len * 0.55, depth - 1, out)
}

function corner(seed: number): string {
  const out: string[] = []
  for (let i = 0; i < 6; i++) {
    const a = (i / 5) * (Math.PI / 2) + (rnd(seed + i, 2) - 0.5) * 0.25
    fern(seed * 11 + i, 0, 0, a, 70 + rnd(seed + i, 3) * 70, 2, out)
  }
  return out.join('')
}

export function Frost({ strength }: { strength: number }) {
  const paths = useMemo(() => [corner(1), corner(2), corner(3), corner(4)], [])
  const style = { '--sx-frost': f(Math.min(1, Math.max(0.35, strength)), 2) } as CSSProperties
  return (
    <div className="sx-frost" style={style} aria-hidden="true">
      {(['tl', 'tr', 'bl', 'br'] as const).map((pos, i) => (
        <svg key={pos} className={`sx-frost-c is-${pos}`} viewBox="0 0 220 220">
          <path d={paths[i]} />
        </svg>
      ))}
    </div>
  )
}

/* ---------- Raindrops on the glass ---------- */

export function GlassDrops({ heavy }: { heavy: boolean }) {
  const drops = useMemo(() => {
    const n = heavy ? 16 : 10
    return Array.from({ length: n }, (_, i): CSSProperties => {
      const size = 6 + rnd(i, 41) * 9
      const dur = 7 + rnd(i, 42) * 9
      return {
        left: `${f(3 + rnd(i, 43) * 94)}%`,
        top: `${f(-10 + rnd(i, 44) * 60)}%`,
        width: `${f(size)}px`,
        height: `${f(size * 1.18)}px`,
        animationDuration: `${f(dur)}s`,
        animationDelay: `-${f(rnd(i, 45) * dur)}s`,
      }
    })
  }, [heavy])
  return (
    <div className="sx-glassdrops" aria-hidden="true">
      {drops.map((s, i) => (
        <i key={i} style={s} />
      ))}
    </div>
  )
}

/* ---------- Fireworks ---------- */

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  c: Rgb
  rocket?: { burstY: number }
}

/**
 * Fireworks launched from behind the horizon: rockets climb from the ground line and burst low in
 * the sky. `day` draws calmer, slightly bigger sparks that still read against a blue sky.
 */
export function Fireworks({ colors = PARTY, day = false }: { colors?: Rgb[]; day?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const key = colors.map((c) => c.join(',')).join(';')
  useEffect(() => {
    const c = ref.current
    if (!c) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const g = c.getContext('2d')
    if (!g) return
    const pal = key.split(';').map((t) => t.split(',').map(Number) as unknown as Rgb)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const size = () => {
      c.width = Math.max(1, c.clientWidth * dpr)
      c.height = Math.max(1, c.clientHeight * dpr)
    }
    size()
    window.addEventListener('resize', size)
    let sparks: Spark[] = []
    let raf = 0
    let last = performance.now()
    let nextLaunch = 300
    const pick = () => pal[Math.floor(Math.random() * pal.length)]
    const launch = () => {
      const x = (0.08 + Math.random() * 0.84) * c.width
      const burstY = (0.2 + Math.random() * 0.4) * c.height
      const rise = c.height - burstY
      // Speed so the rocket slows to a stop right at its burst height
      const vy = -Math.sqrt(2 * 0.05 * dpr * rise)
      sparks.push({ x, y: c.height + 2, vx: (Math.random() - 0.5) * 0.3 * dpr, vy, life: 1, c: [255, 236, 200], rocket: { burstY } })
    }
    const burst = (x: number, y: number) => {
      const a0 = pick()
      const b0 = Math.random() < 0.35 ? pick() : a0
      const n = 40 + Math.floor(Math.random() * 26)
      const speed = (1.3 + Math.random() * 1.1) * dpr
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const v = speed * (0.55 + Math.random() * 0.5)
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c: i % 2 ? a0 : b0 })
      }
    }
    const tick = (now: number) => {
      const dt = Math.min(50, now - last)
      last = now
      nextLaunch -= dt
      if (nextLaunch <= 0) {
        launch()
        if (Math.random() < 0.25) launch()
        nextLaunch = day ? 1000 + Math.random() * 1400 : 800 + Math.random() * 1500
      }
      g.globalCompositeOperation = 'destination-out'
      g.fillStyle = `rgba(0,0,0,${day ? 0.22 : 0.2})`
      g.fillRect(0, 0, c.width, c.height)
      g.globalCompositeOperation = day ? 'source-over' : 'lighter'
      const k = dt / 16
      const born: [number, number][] = []
      sparks = sparks.filter((s) => s.life > 0)
      for (const s of sparks) {
        if (s.rocket) {
          s.vy += 0.05 * dpr * k
          s.x += s.vx * k
          s.y += s.vy * k
          if (s.vy >= 0 || s.y <= s.rocket.burstY) {
            s.life = 0
            born.push([s.x, s.y])
            continue
          }
          g.fillStyle = 'rgba(255,236,200,0.9)'
          g.beginPath()
          g.arc(s.x, s.y, 1.3 * dpr, 0, Math.PI * 2)
          g.fill()
          continue
        }
        s.vy += 0.028 * dpr * k
        s.vx *= 0.984
        s.vy *= 0.984
        s.x += s.vx * k
        s.y += s.vy * k
        s.life -= 0.011 * k
        const [r, gg, b] = s.c
        g.fillStyle = `rgba(${r},${gg},${b},${Math.max(0, s.life)})`
        g.beginPath()
        g.arc(s.x, s.y, (day ? 1.9 : 1.6) * dpr, 0, Math.PI * 2)
        g.fill()
      }
      for (const [x, y] of born) burst(x, y)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', size)
    }
  }, [key, day])
  return <canvas ref={ref} className="sx-fireworks" aria-hidden="true" />
}
