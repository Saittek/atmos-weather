import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'

const STEP_MIN = 5
const TICK_W = 14

/** Start of the local day (unix seconds) that `t` falls on */
export function dayStart(t: number): number {
  const d = new Date(t * 1000)
  d.setHours(0, 0, 0, 0)
  return Math.floor(d.getTime() / 1000)
}

/**
 * A scrolling dial of departure times in 5-minute steps for one day.
 * Swipe it, or nudge with − / +. `min` is the earliest time allowed (now, rounded up).
 */
export function TimeDial({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (t: number) => void }) {
  const day = dayStart(value)
  const first = Math.max(day, Math.ceil(min / (STEP_MIN * 60)) * STEP_MIN * 60)
  const last = Math.min(day + 86400 - STEP_MIN * 60, max)
  const count = Math.max(1, Math.floor((last - first) / (STEP_MIN * 60)) + 1)
  const ticks = useMemo(() => Array.from({ length: count }, (_, i) => first + i * STEP_MIN * 60), [first, count])
  const idx = Math.min(count - 1, Math.max(0, Math.round((value - first) / (STEP_MIN * 60))))

  const strip = useRef<HTMLDivElement>(null)
  const fromScroll = useRef(false)
  const settle = useRef<number | undefined>(undefined)

  // Move the dial when the time changes from outside (buttons, day chips)
  useLayoutEffect(() => {
    if (fromScroll.current) {
      fromScroll.current = false
      return
    }
    const el = strip.current
    if (el) el.scrollTo({ left: idx * TICK_W, behavior: 'auto' })
  }, [idx, first])

  useEffect(() => () => window.clearTimeout(settle.current), [])

  const onScroll = () => {
    const el = strip.current
    if (!el) return
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      const i = Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / TICK_W)))
      if (ticks[i] !== value) {
        fromScroll.current = true
        onChange(ticks[i])
      }
    }, 90)
  }

  const nudge = (d: number) => onChange(ticks[Math.min(count - 1, Math.max(0, idx + d))])
  const shown = new Date(ticks[idx] * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

  return (
    <div className="tv-dial">
      <div className="tv-dial-top">
        <button type="button" className="tv-dial-btn" aria-label="5 minutes earlier" onClick={() => nudge(-1)} disabled={idx === 0}>
          −
        </button>
        <output className="tv-dial-time" aria-live="polite">
          {shown}
        </output>
        <button type="button" className="tv-dial-btn" aria-label="5 minutes later" onClick={() => nudge(1)} disabled={idx === count - 1}>
          +
        </button>
      </div>
      <div
        ref={strip}
        className="tv-dial-strip"
        onScroll={onScroll}
        role="slider"
        tabIndex={0}
        aria-label="Leaving time"
        aria-valuemin={0}
        aria-valuemax={count - 1}
        aria-valuenow={idx}
        aria-valuetext={shown}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); nudge(-1) }
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); nudge(1) }
          if (e.key === 'PageDown') { e.preventDefault(); nudge(-12) }
          if (e.key === 'PageUp') { e.preventDefault(); nudge(12) }
        }}
      >
        <div className="tv-dial-pad" />
        {ticks.map((t) => {
          const d = new Date(t * 1000)
          const m = d.getMinutes()
          const hour = m === 0
          return (
            <span key={t} className={`tv-tick${hour ? ' is-hour' : m % 15 === 0 ? ' is-q' : ''}`}>
              {hour && <em>{d.toLocaleTimeString(undefined, { hour: 'numeric' })}</em>}
            </span>
          )
        })}
        <div className="tv-dial-pad" />
      </div>
      <span className="tv-dial-needle" aria-hidden="true" />
    </div>
  )
}
