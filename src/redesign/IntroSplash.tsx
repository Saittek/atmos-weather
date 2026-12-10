import { useEffect, useMemo, useState } from 'react'
import { isNativeApp } from '../lib/native'
import './solara-intro.css'

const SEEN_KEY = 'solara-intro-seen'
const TOTAL_MS = 3200
const REDUCED_MS = 700

/** Play on every cold start of the app; once per browser session on the website. */
function shouldPlay(): boolean {
  if (typeof window === 'undefined') return false
  if (new URLSearchParams(window.location.search).has('nointro')) return false
  if (isNativeApp()) return true
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return false
    sessionStorage.setItem(SEEN_KEY, '1')
  } catch {
    /* storage blocked: still play once for this page load */
  }
  return true
}

/**
 * Launch animation: twilight sky, the sun rises over the hills, the moon slides
 * across it, the corona bursts with a diamond-ring flash, "Solara" fades in,
 * then everything dissolves into the app. Tap anywhere to skip.
 */
export function IntroSplash() {
  const [show, setShow] = useState(shouldPlay)
  const [leaving, setLeaving] = useState(false)
  const reduced = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  )

  useEffect(() => {
    if (!show) return
    const total = reduced ? REDUCED_MS : TOTAL_MS
    const t1 = window.setTimeout(() => setLeaving(true), total - 450)
    const t2 = window.setTimeout(() => setShow(false), total)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [show, reduced])

  const skip = () => {
    setLeaving(true)
    window.setTimeout(() => setShow(false), 380)
  }

  const stars = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => {
        const r = (n: number) => {
          const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453
          return x - Math.floor(x)
        }
        return {
          left: `${(r(1) * 100).toFixed(1)}%`,
          top: `${(r(2) * 62).toFixed(1)}%`,
          width: `${(1 + r(3) * 1.8).toFixed(1)}px`,
          height: `${(1 + r(3) * 1.8).toFixed(1)}px`,
          animationDelay: `${(0.2 + r(4) * 0.9).toFixed(2)}s`,
        }
      }),
    [],
  )

  if (!show) return null

  return (
    <div
      className={`intro${leaving ? ' is-leaving' : ''}${reduced ? ' is-reduced' : ''}`}
      onClick={skip}
      role="presentation"
      aria-hidden="true"
    >
      <div className="intro-sky" />
      <div className="intro-dusk" />
      {stars.map((s, i) => (
        <span key={i} className="intro-star" style={s} />
      ))}

      <div className="intro-stage">
        <div className="intro-halo" />
        <div className="intro-rays" />
        <div className="intro-sunwrap">
          <div className="intro-sun" />
        </div>
        <div className="intro-corona" />
        <div className="intro-moon" />
        <div className="intro-bead" />
        <div className="intro-flare" />
      </div>

      <svg className="intro-land" viewBox="0 0 100 40" preserveAspectRatio="none">
        <path d="M0 18c14-6 24-6 36-2s22 5 34-1 22-6 30-3V40H0z" fill="#0B0F22" />
        <path d="M0 26c18-5 30-4 44 0s30 4 56-2V40H0z" fill="#04060E" />
        <path d="M14 27l-4 8h8zM14 22.5l-3.4 7h6.8zM14 18.8l-2.6 5.4h5.2zM82 25l-3.4 7h6.8zM82 21l-2.8 5.6h5.6zM82 17.8l-2.2 4.4h4.4zM89 27l-2.8 5.6h5.6zM89 24l-2.2 4.4h4.4z" fill="#04060E" />
      </svg>

      <div className="intro-word">
        {'Solara'.split('').map((ch, i) => (
          <span key={i} style={{ animationDelay: `${1.75 + i * 0.06}s` }}>
            {ch}
          </span>
        ))}
      </div>
    </div>
  )
}
