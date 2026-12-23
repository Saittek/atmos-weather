import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { SCENES, rnd, type SceneKey } from './scene'
import type { HolidayId } from './special/holidays'
import type { SunPhase } from './special/sunPhase'
import { moonPhase } from '../utils/moon'
import './special/special.css'

interface Strike {
  id: number
  x: number
  h: number
  w: number
  v: 0 | 1
  flip: boolean
}

const BOLTS: [string, string][] = [
  ['M55 0 L42 70 L58 80 L34 150 L52 160 L28 240 L44 248 L30 320', 'M58 80 L78 122 L72 146 M34 150 L18 186'],
  ['M45 0 L60 60 L44 72 L66 140 L48 152 L70 230 L54 240 L68 320', 'M44 72 L24 112 L30 134 M66 140 L84 170'],
]

const f = (n: number, d = 1) => n.toFixed(d)

/** Light near the horizon for the time of day: [bottom colour, top colour, strength 0–1] */
const PHASE_TINT: Record<SunPhase, [string, string, number] | null> = {
  day: null,
  night: null,
  dawn: ['rgba(255,150,170,0.62)', 'rgba(120,90,170,0.32)', 1],
  morning: ['rgba(255,214,160,0.38)', 'rgba(255,235,200,0.06)', 1],
  golden: ['rgba(255,168,72,0.6)', 'rgba(255,210,140,0.12)', 1],
  dusk: ['rgba(255,104,84,0.6)', 'rgba(88,52,140,0.42)', 1],
}

/** Cloud colours: top (lit) and bottom (shaded), and how solid they look */
const CLOUD_TONES = {
  light: { top: '#FFFFFF', bottom: '#D9E2EE', min: 0.82, max: 0.95 },
  grey: { top: '#D3DAE5', bottom: '#8E9AAD', min: 0.72, max: 0.88 },
  dark: { top: '#6E7892', bottom: '#363E54', min: 0.78, max: 0.92 },
  night: { top: '#4C577C', bottom: '#262E4C', min: 0.6, max: 0.75 },
  severe: { top: '#46524F', bottom: '#151D1C', min: 0.85, max: 0.96 },
} as const

/** How much of the sunrise/sunset colour shows through each kind of sky */
const TINT_BY_SCENE: Partial<Record<SceneKey, number>> = {
  clear: 1,
  partly: 0.95,
  night: 0.9,
  partlynight: 0.85,
  cloudy: 0.5,
  fog: 0.35,
  snow: 0.4,
  rain: 0.3,
}

/**
 * Tonight's real moon: the lit part follows the actual phase (crescent, quarter, gibbous, full),
 * lit on the right while waxing and the left while waning (mirrored south of the equator).
 * The dark part shows only as a faint earthshine disk, the way it looks in the sky.
 */
function SkyMoon({ south, orange = false }: { south: boolean; orange?: boolean }) {
  const [phase, setPhase] = useState(() => moonPhase().phase)
  useEffect(() => {
    const id = window.setInterval(() => setPhase(moonPhase().phase), 30 * 60_000)
    return () => window.clearInterval(id)
  }, [])
  const r = 46
  const lit = Math.cos(phase * 2 * Math.PI) // 1 new → -1 full → 1 new
  const waxing = phase < 0.5
  const rx = Math.abs(lit) * r
  const outer = waxing ? 1 : 0
  const inner = lit > 0 ? (waxing ? 0 : 1) : waxing ? 1 : 0
  const litPath = `M50 4 A${r} ${r} 0 0 ${outer} 50 96 A${f2(rx)} ${r} 0 0 ${inner} 50 4Z`
  const illum = (1 - lit) / 2
  const id = useMemo(() => `m${Math.round(Math.random() * 1e6)}`, [])
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" overflow="visible" style={south ? { transform: 'scaleX(-1)' } : undefined}>
      <defs>
        <clipPath id={`${id}c`}>
          <path d={litPath} />
        </clipPath>
        <filter id={`${id}g`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id={`${id}s`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>
      {/* the unlit disk: blocks the stars behind it, with a faint earthshine */}
      <circle cx="50" cy="50" r={r} fill="rgb(14, 20, 42)" />
      <circle cx="50" cy="50" r={r} fill="rgba(190, 205, 240, 0.08)" stroke="rgba(255, 255, 255, 0.14)" strokeWidth="1" />
      {illum > 0.02 && (
        <>
          <path d={litPath} fill={orange ? 'rgba(255, 160, 70, 0.8)' : 'rgba(245, 240, 222, 0.75)'} filter={`url(#${id}g)`} opacity={0.35 + illum * 0.45} />
          <path d={litPath} fill={orange ? '#ffb057' : '#f3efe0'} />
          {/* a few soft "seas" so it reads as the moon, clipped to the lit part */}
          <g clipPath={`url(#${id}c)`}>
            <g fill={orange ? 'rgba(160, 70, 20, 0.2)' : 'rgba(120, 125, 140, 0.14)'} filter={`url(#${id}s)`}>
            <circle cx="38" cy="34" r="11" />
            <circle cx="58" cy="28" r="8" />
            <circle cx="62" cy="52" r="12" />
            <circle cx="44" cy="62" r="7" />
            <circle cx="66" cy="72" r="6" />
            </g>
          </g>
        </>
      )}
    </svg>
  )
}

/* ---------- Holiday touches in the sky ---------- */

/** Points on the classic heart curve, scaled into a 0–100 box */
function heartPoints(n: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2
    const x = 16 * Math.sin(t) ** 3
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
    return [50 + x * 2.6, 46 - y * 2.6]
  })
}

/** Valentine's night: a little heart-shaped constellation */
function HeartStars() {
  const pts = heartPoints(10)
  return (
    <svg className="sx-heartstars" viewBox="0 0 100 100" aria-hidden="true">
      <path d={`M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')} Z`} fill="none" stroke="rgba(255, 190, 220, 0.32)" strokeWidth="0.8" />
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2.4 : 1.7} className="sx-heartstar" style={{ animationDelay: `${(i * 0.37).toFixed(2)}s` }} />
      ))}
    </svg>
  )
}

/** Valentine's day: a faint heart traced by a jet's contrail */
function ContrailHeart() {
  const pts = heartPoints(60)
  return (
    <svg className="sx-contrail" viewBox="0 0 100 100" aria-hidden="true">
      <path d={`M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')} Z`} fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  )
}

const BAT = 'M12 4.2C11.2 2.9 10.3 2.8 9.8 3.6 8.2 1.4 5 .9 1 2.3c2.2.8 3.3 2.4 3.5 4.2 1.2-.8 2.8-.6 3.8.6.8-1.2 2.4-1.4 3.7.6 1.3-2 2.9-1.8 3.7-.6 1-1.2 2.6-1.4 3.8-.6.2-1.8 1.3-3.4 3.5-4.2-4-1.4-7.2-.9-8.8 1.3-.5-.8-1.4-.7-2.2.6ZM11.2 3.4l.3-1.4.5 1.1.5-1.1.3 1.4Z'

/** Halloween night: a few bats flitting across the moon */
function Bats() {
  return (
    <div className="sx-bats">
      {[0, 1, 2].map((i) => (
        <span key={i} className={`sx-bat is-${i}`}>
          <svg viewBox="0 0 24 9">
            <path d={BAT} />
          </svg>
        </span>
      ))}
    </div>
  )
}

/** One reindeer in full flight, facing right, centred on (x, y) */
function deer(x: number, y: number): string {
  return [
    `M${x - 4} ${y} q0 -1.9 3.6 -1.9 h2.2 l1.7 -2.6 1.5 .3 .5 .8 -1.2 .4 -1.4 2.4 q-.4 2.1 -3 2.1 h-1.5 q-2.4 0 -2.4 -1.5z`,
    `M${x + 1.4} ${y + 0.8} l2.4 1.4 -.3 .5 -2.6 -1.2z M${x - 3} ${y + 0.6} l-2.6 1.2 -.2 -.5 2.3 -1.4z`,
  ].join(' ')
}

/** Christmas Eve: a little sleigh and reindeer silhouette, with a glowing lantern on the front, that crosses the sky every so often */
function Sleigh() {
  const herd = [36, 47, 58].map((x, i) => deer(x, 9 - i * 0.6)).join(' ')
  const glowId = `lg${useId().replace(/:/g, '')}`
  return (
    <div className="sx-sleigh">
      <svg viewBox="0 0 66 16">
        <defs>
          <radialGradient id={glowId}>
            <stop offset="0" stopColor="rgba(255, 214, 120, 0.85)" />
            <stop offset="0.35" stopColor="rgba(255, 190, 90, 0.35)" />
            <stop offset="1" stopColor="rgba(255, 170, 70, 0)" />
          </radialGradient>
        </defs>
        {/* the lantern's glow lighting the way */}
        <circle className="sx-lantern-glow" cx="21.2" cy="7.6" r="7" fill={`url(#${glowId})`} />
        <path d={herd} />
        {/* antlers */}
        <path d="M39.1 5.2l.3-2 M39.4 3.9l1-.8 M50.1 4.6l.3-2 M50.4 3.3l1-.8 M61.1 4l.3-2 M61.4 2.7l1-.8" stroke="currentColor" strokeWidth="0.5" fill="none" strokeLinecap="round" />
        {/* reins */}
        <path d="M17 7.6 Q26 9.6 32.5 8.2 M40 8.4 Q42 9.4 43.5 7.6 M51 7.8 Q53 8.8 54.5 7" stroke="currentColor" strokeWidth="0.35" fill="none" />
        {/* the sleigh, its driver and the sack */}
        <path d="M3.6 11.2 q-1.6 -5.4 1.4 -6.4 l.6 2.6 h9.6 l2.2 -2.2 .9 .3 -1.4 4.2 q-.7 1.5 -2.8 1.5z M7.6 6.9 q.2 -3.2 2.2 -3.4 a1.3 1.3 0 1 1 1.8 -.6 q1.2 1 1 4z M4.2 6.9 q-.6 -3.4 1.6 -3.6 1.6 .1 1.6 3.6z" />
        <path d="M2 13.4 h14.2 q2.4 0 3 -2 M6 11.2 v2.2 M13 11.2 v2.2" stroke="currentColor" strokeWidth="0.6" fill="none" strokeLinecap="round" />
        {/* the lantern on a little pole off the front of the sleigh */}
        <path d="M16.8 5.2 q2.6 -1.3 4.4 .2 M21.2 5.4 v.8" stroke="currentColor" strokeWidth="0.45" fill="none" strokeLinecap="round" />
        <path d="M20.3 6.2 h1.8 l-.15 2.4 h-1.5z" fill="#ffd27a" />
        <path d="M20.1 6.2 h2.2 M20.2 8.7 h2" stroke="currentColor" strokeWidth="0.4" />
      </svg>
    </div>
  )
}

const f2 = (n: number) => n.toFixed(2)

/** Full-screen animated sky that matches the weather. Purely decorative. */
export function SkyBackground({
  scene,
  phase = 'day',
  aurora = 'none',
  heat = false,
  holiday = null,
  sleigh = false,
  halo = false,
  south = false,
}: {
  scene: SceneKey
  /** Where the sun is: paints dawn, golden hour and dusk colours */
  phase?: SunPhase
  /** Northern lights curtains (only drawn in a night sky) */
  aurora?: 'none' | 'faint' | 'bright'
  /** Heat shimmer near the ground */
  heat?: boolean
  /** A light holiday touch: bats and an orange moon on Halloween, pink stars on Valentine's Day */
  holiday?: HolidayId | null
  /** Christmas Eve night: a sleigh crosses the sky now and then */
  sleigh?: boolean
  /** Solstice / equinox ring around the sun or moon */
  halo?: boolean
  /** Southern hemisphere: the moon's lit side is mirrored */
  south?: boolean
}) {
  const spec = SCENES[scene]
  const tint = PHASE_TINT[phase]
  const tintAmt = tint ? (TINT_BY_SCENE[scene] ?? 0.2) : 0
  const lowSun = phase === 'golden' || phase === 'dawn' || phase === 'morning'
  const showAurora = aurora !== 'none' && (spec.stars || phase === 'dusk')
  const [strike, setStrike] = useState<Strike | null>(null)
  const lightningRef = useRef(spec.lightning)
  lightningRef.current = spec.lightning
  const severeRef = useRef(spec.severe)
  severeRef.current = spec.severe

  // Random lightning strikes every 1.2–5.5 s while the storm scene is up
  useEffect(() => {
    if (!spec.lightning) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    let t1 = 0
    let t2 = 0
    let n = 0
    const loop = () => {
      t1 = window.setTimeout(() => {
        if (!lightningRef.current) return
        n += 1
        setStrike({
          id: n,
          x: 12 + Math.random() * 76,
          h: 34 + Math.random() * 26,
          w: 55 + Math.random() * 45,
          v: Math.random() < 0.5 ? 0 : 1,
          flip: Math.random() < 0.5,
        })
        // Let sounds / haptics react to the flash
        window.dispatchEvent(new CustomEvent('sx-lightning'))
        window.clearTimeout(t2)
        t2 = window.setTimeout(() => setStrike(null), 650)
        loop()
      }, severeRef.current ? 450 + Math.random() * 1500 : 1200 + Math.random() * 4300)
    }
    loop()
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      setStrike(null)
    }
  }, [spec.lightning])

  const small = typeof window !== 'undefined' && window.innerWidth < 520
  const k = small ? 0.75 : 1.4

  const drops = useMemo(() => {
    if (!spec.rain) return []
    const sev = spec.rain === 'severe'
    const heavy = spec.rain === 'heavy' || sev
    const count = Math.round((sev ? 230 : heavy ? 170 : spec.rain === 'storm' ? 120 : 45) * k)
    const base = sev ? 0.28 : heavy ? 0.36 : spec.rain === 'storm' ? 0.45 : 0.68
    return Array.from({ length: count }, (_, i): CSSProperties => ({
      left: `${f(rnd(i, 1) * 100)}%`,
      height: `${f((heavy ? 22 : 14) + rnd(i, 2) * (heavy ? 20 : 14), 0)}px`,
      opacity: +f(0.35 + rnd(i, 5) * 0.5, 2),
      animationDuration: `${f(base + rnd(i, 3) * 0.3, 2)}s`,
      animationDelay: `-${f(rnd(i, 4) * 2, 2)}s`,
    }))
  }, [spec.rain, k])

  const flakes = useMemo(() => {
    if (!spec.snow) return []
    const heavy = spec.snow === 'heavy'
    const bliz = spec.snow === 'blizzard'
    const count = Math.round((bliz ? 280 : heavy ? 170 : 35) * k)
    return Array.from({ length: count }, (_, i): CSSProperties => {
      const s = bliz ? 2 + rnd(i, 2) * 4 : (heavy ? 3 : 2.5) + rnd(i, 2) * (heavy ? 5.5 : 3.5)
      const dur = bliz ? 0.9 + rnd(i, 3) * 0.9 : heavy ? 3.2 + rnd(i, 3) * 3 : 8 + rnd(i, 3) * 7
      return {
        left: `${f(rnd(i, 1) * 100)}%`,
        width: `${f(s)}px`,
        height: `${f(s)}px`,
        opacity: +f(0.5 + rnd(i, 5) * 0.5, 2),
        animationDuration: `${f(dur, 2)}s`,
        animationDelay: `-${f(rnd(i, 4) * dur, 2)}s`,
      }
    })
  }, [spec.snow, k])

  // Blizzard: blowing-snow gusts streaking sideways across the sky
  const gusts = useMemo(
    () =>
      spec.snow === 'blizzard'
        ? Array.from({ length: 7 }, (_, i): CSSProperties => ({
            top: `${f(8 + i * 12 + rnd(i, 1) * 6)}%`,
            height: `${f(50 + rnd(i, 2) * 70, 0)}px`,
            opacity: +f(0.35 + rnd(i, 5) * 0.35, 2),
            animationDuration: `${f(1.6 + rnd(i, 3) * 1.4, 2)}s`,
            animationDelay: `-${f(rnd(i, 4) * 3, 2)}s`,
          }))
        : [],
    [spec.snow],
  )

  // Real puffy clouds (bumps on a flat base, light on top and shaded underneath) instead of
  // blurred ovals, so a few clouds, overcast and fog all look different
  const tone = CLOUD_TONES[spec.cloudTone ?? (spec.darkClouds ? 'dark' : 'light')]
  const clouds = useMemo(
    () =>
      Array.from({ length: spec.clouds }, (_, i): CSSProperties => {
        const big = spec.overcast || spec.cloudBank
        const w = (big ? 250 : 200) + rnd(i, 2) * 170
        return {
          top: `${f((big ? -8 : -2) + rnd(i, 1) * (big ? 30 : 26))}%`,
          width: `${f(w, 0)}px`,
          height: `${f(w * 0.5, 0)}px`,
          opacity: +f(tone.min + rnd(i, 5) * (tone.max - tone.min), 2),
          ['--ct' as string]: tone.top,
          ['--cb' as string]: tone.bottom,
          animationDuration: `${f(60 + rnd(i, 3) * 60)}s`,
          animationDelay: `-${f(rnd(i, 4) * 110)}s`,
        }
      }),
    [spec.clouds, spec.overcast, spec.cloudBank, tone],
  )

  // Overcast: a still deck of overlapping clouds across the top so the sky reads as fully
  // covered, not a few patches. Two staggered rows; the drifting clouds pass over it.
  const deck = useMemo(
    () =>
      spec.overcast
        ? Array.from({ length: 16 }, (_, i): CSSProperties => {
            const row = i < 8 ? 0 : 1
            const n = i % 8
            const w = 300 + rnd(i, 7) * 160
            return {
              left: `${f(-12 + n * 15 + row * 7 + rnd(i, 8) * 4)}%`,
              top: `${f(row === 0 ? -10 + rnd(i, 9) * 6 : 12 + rnd(i, 9) * 10)}%`,
              width: `${f(w, 0)}px`,
              height: `${f(w * 0.5, 0)}px`,
              opacity: +f(tone.min + rnd(i, 10) * (tone.max - tone.min) * 0.6, 2),
              ['--ct' as string]: tone.top,
              ['--cb' as string]: tone.bottom,
            }
          })
        : [],
    [spec.overcast, tone],
  )

  const stars = useMemo(
    () =>
      spec.stars
        ? Array.from({ length: Math.round(60 * k) }, (_, i): CSSProperties => ({
            left: `${f(rnd(i, 1) * 100)}%`,
            top: `${f(rnd(i, 2) * 55)}%`,
            animationDuration: `${f(2 + rnd(i, 3) * 4, 2)}s`,
            animationDelay: `-${f(rnd(i, 4) * 5, 2)}s`,
          }))
        : [],
    [spec.stars, k],
  )

  const fogs = useMemo(
    () =>
      spec.fog
        ? Array.from({ length: 7 }, (_, i): CSSProperties => ({
            top: `${f(34 + i * 9 + rnd(i, 1) * 5)}%`,
            height: `${f(150 + rnd(i, 2) * 110, 0)}px`,
            opacity: +f(0.22 + rnd(i, 5) * 0.2, 2),
            animationDuration: `${f(16 + rnd(i, 3) * 16)}s`,
            animationDelay: `-${f(rnd(i, 4) * 30)}s`,
          }))
        : [],
    [spec.fog],
  )

  return (
    <div className={`sx-sky is-${phase}${lowSun ? ' is-lowsun' : ''}${holiday ? ` hol-${holiday}` : ''}`} style={{ background: spec.bg }} aria-hidden="true">
      <div
        className="sx-tint"
        style={{
          opacity: tintAmt,
          background: tint ? `linear-gradient(0deg, ${tint[0]} 0%, ${tint[0].replace(/[\d.]+\)$/, '0.18)')} 45%, ${tint[1]} 100%)` : 'none',
        }}
      />
      {/* After dark, skies without a moon (cloudy, fog, rain, snow, storms) go properly dark */}
      {phase === 'night' && !spec.moon && <div className="sx-nightdim" />}
      {spec.sun && (
        <>
          <div className="sx-sun-glow" />
          <div className={`sx-sun${halo ? ' has-halo' : ''}`} />
        </>
      )}
      {spec.stars && stars.map((s, i) => <div key={i} className="sx-star" style={s} />)}
      {showAurora && (
        <div className={`sx-aurora is-${aurora}`}>
          <i />
          <i />
          <i />
        </div>
      )}
      {spec.moon && (
        <div className={`sx-moon${halo ? ' has-halo' : ''}`}>
          <SkyMoon south={south} orange={holiday === 'halloween'} />
        </div>
      )}
      {holiday === 'valentine' && spec.stars && <HeartStars />}
      {holiday === 'valentine' && spec.sun && !spec.stars && <ContrailHeart />}
      {holiday === 'halloween' && (phase === 'night' || phase === 'dusk') && <Bats />}
      {sleigh && <Sleigh />}
      {spec.overcast && <div className={`sx-ceiling is-${spec.cloudTone ?? 'grey'}`} />}
      {spec.severe && <div className="sx-warnglow" />}
      {deck.map((s, i) => (
        <div key={`d${i}`} className="sx-cloud is-still" style={s}>
          <i />
          <i />
          <i />
        </div>
      ))}
      {clouds.map((s, i) => (
        <div key={i} className="sx-cloud" style={s}>
          <i />
          <i />
          <i />
        </div>
      ))}
      {/* Cloudy night: the moon glows faintly through the overcast */}
      {phase === 'night' && spec.overcast && !spec.rain && !spec.snow && (
        <div className="sx-moonveil">
          <i />
        </div>
      )}
      {fogs.map((s, i) => (
        <div key={i} className="sx-fog" style={s} />
      ))}
      {drops.length > 0 && (
        <div className={spec.rain === 'severe' ? 'sx-rain is-severe' : 'sx-rain'}>
          {drops.map((s, i) => (
            <div key={i} className="sx-drop" style={s} />
          ))}
        </div>
      )}
      {flakes.map((s, i) => (
        <div key={i} className={spec.snow === 'blizzard' ? 'sx-flake is-blizzard' : 'sx-flake'} style={s} />
      ))}
      {gusts.map((s, i) => (
        <div key={i} className="sx-gust" style={s} />
      ))}
      {spec.haze ? (
        <div
          className="sx-haze"
          style={{
            background: `linear-gradient(180deg,rgba(220,228,240,${spec.fog ? 0.08 : 0}) ${spec.fog ? 0 : 25}%,rgba(220,228,240,${spec.haze}) 100%)`,
          }}
        />
      ) : null}
      {heat && <div className="sx-heat" />}
      {spec.lightning && <div className="sx-flicker" />}
      {strike && (
        <div key={strike.id}>
          <div className="sx-flash" />
          <svg
            className="sx-bolt"
            viewBox="0 0 100 320"
            preserveAspectRatio="none"
            fill="none"
            stroke="#fff"
            strokeLinecap="round"
            style={{
              left: `${f(strike.x)}%`,
              width: `${f(strike.w, 0)}px`,
              height: `${f(strike.h, 0)}%`,
              transform: `translateX(-50%)${strike.flip ? ' scaleX(-1)' : ''}`,
            }}
          >
            <path d={BOLTS[strike.v][0]} strokeWidth={3.2} vectorEffect="non-scaling-stroke" />
            <path d={BOLTS[strike.v][1]} strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      )}
    </div>
  )
}
