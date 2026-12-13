import { useEffect, useMemo, useState } from 'react'
import { isNativeApp } from '../lib/native'
import { isAppReady, markAppReady, onAppReady } from './appReady'
import './solara-intro.css'

const SEEN_KEY = 'solara-intro-seen'
const TOTAL_MS = 3200
const REDUCED_MS = 700
/** Longest we'll hold the finished logo waiting for the weather */
const MAX_WAIT_MS = 9000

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
 * across it, the corona bursts with a diamond-ring flash, "Solara Weather" fades in,
 * then everything dissolves into the app. The weather loads underneath while it
 * plays; if it isn't in yet, the finished logo holds (with a small status line)
 * until it is. Tap anywhere to skip.
 */
export function IntroSplash() {
  const [show, setShow] = useState(shouldPlay)
  const [leaving, setLeaving] = useState(false)
  const reduced = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  )

  // Routes other than Today don't load weather up front, so nothing to wait for
  useEffect(() => {
    const path = window.location.pathname.replace(/\/+$/, '')
    if (path !== '' && path !== '/index.html') markAppReady()
  }, [])

  const [animDone, setAnimDone] = useState(false)
  const [waiting, setWaiting] = useState(false)

  // 1) Let the animation finish
  useEffect(() => {
    if (!show) return
    const t = window.setTimeout(() => setAnimDone(true), (reduced ? REDUCED_MS : TOTAL_MS) - 450)
    return () => window.clearTimeout(t)
  }, [show, reduced])

  // 2) Then leave as soon as the weather is ready (or after MAX_WAIT_MS)
  useEffect(() => {
    if (!show || !animDone) return
    let t2 = 0
    const leave = () => {
      setLeaving(true)
      t2 = window.setTimeout(() => setShow(false), 450)
    }
    if (isAppReady()) {
      leave()
      return () => window.clearTimeout(t2)
    }
    setWaiting(true)
    const off = onAppReady(leave)
    const cap = window.setTimeout(leave, MAX_WAIT_MS)
    return () => {
      off()
      window.clearTimeout(cap)
      window.clearTimeout(t2)
    }
  }, [show, animDone])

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

      {waiting && !leaving && (
        <div className="intro-wait" role="status">
          Getting your weather…
        </div>
      )}

      <div className="intro-word">
        {'Solara Weather'.split('').map((ch, i) => (
          <span key={i} style={{ animationDelay: `${1.75 + i * 0.05}s` }}>
            {ch === ' ' ? '\u00a0' : ch}
          </span>
        ))}
      </div>
    </div>
  )
}
