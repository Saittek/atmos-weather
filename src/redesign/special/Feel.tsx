/**
 * "Weather you can feel": frost creeping in from the screen edges in bitter cold, raindrops
 * sliding down the glass while it rains, and New Year's fireworks. All purely decorative.
 */
import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { rnd } from '../scene'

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
  hue: number
}

export function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const g = c.getContext('2d')
    if (!g) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const size = () => {
      c.width = c.clientWidth * dpr
      c.height = c.clientHeight * dpr
    }
    size()
    window.addEventListener('resize', size)
    let sparks: Spark[] = []
    let raf = 0
    let last = performance.now()
    let nextBurst = 400
    const burst = () => {
      const x = (0.15 + Math.random() * 0.7) * c.width
      const y = (0.08 + Math.random() * 0.32) * c.height
      const hue = [45, 330, 200, 120, 280, 15][Math.floor(Math.random() * 6)]
      const n = 46 + Math.floor(Math.random() * 30)
      const speed = (1.6 + Math.random() * 1.2) * dpr
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const v = speed * (0.6 + Math.random() * 0.5)
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, hue: hue + Math.random() * 20 })
      }
    }
    const tick = (now: number) => {
      const dt = Math.min(50, now - last)
      last = now
      nextBurst -= dt
      if (nextBurst <= 0) {
        burst()
        nextBurst = 700 + Math.random() * 1500
      }
      g.globalCompositeOperation = 'destination-out'
      g.fillStyle = 'rgba(0,0,0,0.22)'
      g.fillRect(0, 0, c.width, c.height)
      g.globalCompositeOperation = 'lighter'
      const k = dt / 16
      sparks = sparks.filter((s) => s.life > 0)
      for (const s of sparks) {
        s.vy += 0.03 * dpr * k
        s.vx *= 0.985
        s.vy *= 0.985
        s.x += s.vx * k
        s.y += s.vy * k
        s.life -= 0.012 * k
        g.fillStyle = `hsla(${s.hue},95%,65%,${Math.max(0, s.life)})`
        g.beginPath()
        g.arc(s.x, s.y, 1.6 * dpr, 0, Math.PI * 2)
        g.fill()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', size)
    }
  }, [])
  return <canvas ref={ref} className="sx-fireworks" aria-hidden="true" />
}
