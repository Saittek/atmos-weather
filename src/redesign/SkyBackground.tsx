import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { SCENES, rnd, type SceneKey } from './scene'
import { Fireworks } from './special/Feel'
import type { SunPhase } from './special/sunPhase'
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

/** Full-screen animated sky that matches the weather. Purely decorative. */
export function SkyBackground({
  scene,
  phase = 'day',
  aurora = 'none',
  heat = false,
  fireworks = false,
  halo = false,
}: {
  scene: SceneKey
  /** Where the sun is: paints dawn, golden hour and dusk colours */
  phase?: SunPhase
  /** Northern lights curtains (only drawn in a night sky) */
  aurora?: 'none' | 'faint' | 'bright'
  /** Heat shimmer near the ground */
  heat?: boolean
  /** New Year's fireworks */
  fireworks?: boolean
  /** Solstice / equinox ring around the sun or moon */
  halo?: boolean
}) {
  const spec = SCENES[scene]
  const tint = PHASE_TINT[phase]
  const tintAmt = tint ? (TINT_BY_SCENE[scene] ?? 0.2) : 0
  const lowSun = phase === 'golden' || phase === 'dawn' || phase === 'morning'
  const showAurora = aurora !== 'none' && (spec.stars || phase === 'dusk')
  const [strike, setStrike] = useState<Strike | null>(null)
  const lightningRef = useRef(spec.lightning)
  lightningRef.current = spec.lightning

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
      }, 1200 + Math.random() * 4300)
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
    const heavy = spec.rain === 'heavy'
    const count = Math.round((heavy ? 170 : spec.rain === 'storm' ? 120 : 45) * k)
    const base = heavy ? 0.36 : spec.rain === 'storm' ? 0.45 : 0.68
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
    const count = Math.round((heavy ? 170 : 35) * k)
    return Array.from({ length: count }, (_, i): CSSProperties => {
      const s = (heavy ? 3 : 2.5) + rnd(i, 2) * (heavy ? 5.5 : 3.5)
      const dur = heavy ? 3.2 + rnd(i, 3) * 3 : 8 + rnd(i, 3) * 7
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

  const clouds = useMemo(
    () =>
      Array.from({ length: spec.clouds }, (_, i): CSSProperties => ({
        top: `${f(-6 + rnd(i, 1) * 34)}%`,
        width: `${f(240 + rnd(i, 2) * 200, 0)}px`,
        height: `${f(90 + rnd(i, 6) * 80, 0)}px`,
        background: spec.darkClouds ? '#8A91AC' : '#FFFFFF',
        opacity: +f((spec.darkClouds ? 0.35 : 0.22) + rnd(i, 5) * 0.25, 2),
        animationDuration: `${f(38 + rnd(i, 3) * 40)}s`,
        animationDelay: `-${f(rnd(i, 4) * 70)}s`,
      })),
    [spec.clouds, spec.darkClouds],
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
            top: `${f(6 + i * 13 + rnd(i, 1) * 5)}%`,
            height: `${f(150 + rnd(i, 2) * 110, 0)}px`,
            opacity: +f(0.22 + rnd(i, 5) * 0.2, 2),
            animationDuration: `${f(16 + rnd(i, 3) * 16)}s`,
            animationDelay: `-${f(rnd(i, 4) * 30)}s`,
          }))
        : [],
    [spec.fog],
  )

  return (
    <div className={`sx-sky is-${phase}${lowSun ? ' is-lowsun' : ''}`} style={{ background: spec.bg }} aria-hidden="true">
      <div
        className="sx-tint"
        style={{
          opacity: tintAmt,
          background: tint ? `linear-gradient(0deg, ${tint[0]} 0%, ${tint[0].replace(/[\d.]+\)$/, '0.18)')} 45%, ${tint[1]} 100%)` : 'none',
        }}
      />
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
      {spec.moon && <div className={`sx-moon${halo ? ' has-halo' : ''}`} />}
      {fireworks && <Fireworks />}
      {clouds.map((s, i) => (
        <div key={i} className="sx-cloud" style={s} />
      ))}
      {fogs.map((s, i) => (
        <div key={i} className="sx-fog" style={s} />
      ))}
      {drops.length > 0 && (
        <div className="sx-rain">
          {drops.map((s, i) => (
            <div key={i} className="sx-drop" style={s} />
          ))}
        </div>
      )}
      {flakes.map((s, i) => (
        <div key={i} className="sx-flake" style={s} />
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
