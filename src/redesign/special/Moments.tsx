/**
 * "Moments worth sharing": spots a day that stands out (first snow of the season, coldest or
 * hottest day of the year so far) by comparing today's forecast with the season's archive.
 */
import { useEffect, useState } from 'react'
import type { LocationResult, WeatherData } from '../../api/types'
import { fetchAlmanac } from '../insights/history'
import { localParts } from './sunPhase'

export interface Moment {
  key: string
  title: string
  detail: string
}

const DISMISS_KEY = 'solara-moment-dismissed'

function dismissed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DISMISS_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

export function dismissMoment(key: string) {
  try {
    localStorage.setItem(DISMISS_KEY, JSON.stringify([...dismissed(), key].slice(-30)))
  } catch {
    /* ignore */
  }
}

/** The day's standout moment, if any (checks the archive only when today looks like a candidate) */
export function useMoment(w: WeatherData | null, loc: LocationResult | null, fmt: (c: number) => string, fmtSnow: (cm: number) => string): Moment | null {
  const [moment, setMoment] = useState<Moment | null>(null)
  const lat = loc?.latitude
  const lon = loc?.longitude
  const lo = w?.daily.temperature_2m_min?.[0]
  const hi = w?.daily.temperature_2m_max?.[0]
  const snow = w?.daily.snowfall_sum?.[0] ?? 0
  const tz = w?.timezone

  useEffect(() => {
    setMoment(null)
    if (lat == null || lon == null || lo == null || hi == null) return
    const now = localParts(Date.now(), tz)
    const day = `${now.y}-${String(now.m).padStart(2, '0')}-${String(now.d).padStart(2, '0')}`
    const place = `${lat.toFixed(2)},${lon.toFixed(2)}`
    const coldSeason = now.m >= 10 || now.m <= 3
    const hotSeason = now.m >= 5 && now.m <= 9
    const snowSeason = now.m >= 8 || now.m <= 1
    const candidates = {
      snow: snowSeason && snow >= 0.5,
      cold: coldSeason && lo <= -12,
      hot: hotSeason && hi >= 26,
    }
    if (!candidates.snow && !candidates.cold && !candidates.hot) return
    let live = true
    const gone = dismissed()
    const pick = (m: Moment) => {
      if (!live || gone.includes(m.key)) return false
      setMoment(m)
      return true
    }
    ;(async () => {
      try {
        if (candidates.snow || candidates.cold) {
          const season = await fetchAlmanac(lat, lon, 'season')
          if (season.days.length < 20) return
          if (candidates.snow && !season.firstSnow) {
            if (pick({ key: `${day}:${place}:snow`, title: 'First snow of the season', detail: `About ${fmtSnow(snow)} expected today` })) return
          }
          if (candidates.cold && season.coldest && lo < season.coldest.lo) {
            // A colder low than anything since Aug 1; also check the calendar year when it's long enough
            let title = 'Coldest day of the season so far'
            let since = new Date(`${season.from}T12:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
            if (now.m >= 3 || now.m === 12) {
              const year = await fetchAlmanac(lat, lon, 'year').catch(() => null)
              if (year?.coldest && year.days.length > 60 && lo < year.coldest.lo) {
                title = 'Coldest day of the year so far'
                since = 'January 1'
              }
            }
            if (pick({ key: `${day}:${place}:cold`, title, detail: `A low of ${fmt(lo)} — colder than any day since ${since}` })) return
          }
        }
        if (candidates.hot) {
          const year = await fetchAlmanac(lat, lon, 'year')
          if (year.warmest && year.days.length > 60 && hi > year.warmest.hi) {
            pick({ key: `${day}:${place}:hot`, title: 'Hottest day of the year so far', detail: `A high of ${fmt(hi)} — warmer than any day since January 1` })
          }
        }
      } catch {
        /* no archive, no moment */
      }
    })()
    return () => {
      live = false
    }
  }, [lat, lon, lo, hi, snow, tz]) // eslint-disable-line react-hooks/exhaustive-deps

  return moment
}

export function MomentCard({ moment, onShare, onClose, busy }: { moment: Moment; onShare: () => void; onClose: () => void; busy: boolean }) {
  return (
    <section className="sx-card sx-glass sx-moment" aria-label="Today's moment">
      <span className="sx-moment-spark" aria-hidden="true">
        ✦
      </span>
      <div className="sx-moment-text">
        <strong>{moment.title}</strong>
        <span>{moment.detail}</span>
      </div>
      <button type="button" className="sx-moment-share" onClick={onShare} disabled={busy}>
        {busy ? 'Making…' : 'Share'}
      </button>
      <button type="button" className="sx-moment-x" onClick={onClose} aria-label="Hide this moment">
        ×
      </button>
    </section>
  )
}
