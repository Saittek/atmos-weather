/**
 * Forecast confidence: ask Open-Meteo for the same place from four independent models
 * (Environment Canada GEM, ECMWF, NOAA GFS, DWD ICON) and see how much they agree.
 */

export const MODELS = [
  { id: 'gem_seamless', name: 'Environment Canada' },
  { id: 'ecmwf_ifs025', name: 'European (ECMWF)' },
  { id: 'gfs_seamless', name: 'US (GFS)' },
  { id: 'icon_seamless', name: 'German (ICON)' },
] as const

export interface ModelDay {
  model: string
  hi: number | null
  lo: number | null
  precip: number | null
  snow: number | null
}

export interface Confidence {
  /** 'high' = models agree, 'medium' = some spread, 'low' = models split */
  level: 'high' | 'medium' | 'low'
  /** Short headline, e.g. "Models agree" */
  headline: string
  /** One-line explanation */
  detail: string
  /** Which day it describes ("today" / "tomorrow") */
  day: 'today' | 'tomorrow'
  hiRange: [number, number] | null
  precipRange: [number, number] | null
  snowRange: [number, number] | null
  wetVotes: number
  models: ModelDay[]
}

const cache = new Map<string, { at: number; data: ModelDay[][] }>()

/** Per model, per day (index 0 = today), from Open-Meteo multi-model daily values */
export async function fetchModelDays(lat: number, lon: number): Promise<ModelDay[][]> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.data
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum',
    models: MODELS.map((m) => m.id).join(','),
    forecast_days: '3',
    timezone: 'auto',
  })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new Error(`models ${res.status}`)
  const j = (await res.json()) as { daily?: Record<string, (number | null)[]> }
  const d = j.daily ?? {}
  const days: ModelDay[][] = [0, 1, 2].map((i) =>
    MODELS.map((m) => ({
      model: m.name,
      hi: d[`temperature_2m_max_${m.id}`]?.[i] ?? null,
      lo: d[`temperature_2m_min_${m.id}`]?.[i] ?? null,
      precip: d[`precipitation_sum_${m.id}`]?.[i] ?? null,
      snow: d[`snowfall_sum_${m.id}`]?.[i] ?? null,
    })),
  )
  cache.set(key, { at: Date.now(), data: days })
  return days
}

function range(vals: (number | null)[]): [number, number] | null {
  const v = vals.filter((x): x is number => x != null && Number.isFinite(x))
  if (v.length < 2) return null
  return [Math.min(...v), Math.max(...v)]
}

/** Judge agreement for today, or tomorrow once it's evening */
export function judgeConfidence(days: ModelDay[][], fmtTemp: (c: number) => string, now = new Date()): Confidence | null {
  const useTomorrow = now.getHours() >= 17
  const models = days[useTomorrow ? 1 : 0]
  if (!models?.length) return null
  const hiRange = range(models.map((m) => m.hi))
  const precipRange = range(models.map((m) => m.precip))
  const snowRange = range(models.map((m) => m.snow))
  if (!hiRange) return null
  const counted = models.filter((m) => m.precip != null)
  const wetVotes = counted.filter((m) => (m.precip ?? 0) >= 0.5).length
  const anyWet = wetVotes > 0
  const allWet = wetVotes === counted.length && counted.length > 0
  const snowy = (snowRange?.[1] ?? 0) >= 0.5
  const hiSpread = hiRange[1] - hiRange[0]
  const amtSpread = snowy && snowRange ? snowRange[1] - snowRange[0] : precipRange ? precipRange[1] - precipRange[0] : 0
  const dayWord = useTomorrow ? 'tomorrow' : 'today'

  let level: Confidence['level'] = 'high'
  if (hiSpread > 6 || (anyWet && !allWet && wetVotes <= counted.length / 2)) level = 'low'
  else if (hiSpread > 3 || (anyWet && !allWet) || amtSpread > (snowy ? 4 : 5)) level = 'medium'

  const amount = (() => {
    if (!anyWet) return null
    if (snowy && snowRange) {
      const lo = Math.round(snowRange[0])
      const hi = Math.max(lo, Math.round(snowRange[1]))
      return lo === hi ? `about ${hi} cm of snow` : lo === 0 ? `up to ${hi} cm of snow` : `${lo}–${hi} cm of snow`
    }
    if (precipRange) {
      const lo = Math.round(precipRange[0])
      const hi = Math.max(lo, Math.round(precipRange[1]))
      return hi <= 1 ? 'a little rain' : lo === hi ? `about ${hi} mm of rain` : lo === 0 ? `up to ${hi} mm of rain` : `${lo}–${hi} mm of rain`
    }
    return null
  })()

  const highs =
    fmtTemp(hiRange[0]) === fmtTemp(hiRange[1]) ? `high near ${fmtTemp(hiRange[1])}` : `highs ${fmtTemp(hiRange[0])} to ${fmtTemp(hiRange[1])}`
  let headline: string
  let detail: string
  if (level === 'high') {
    headline = 'Models agree'
    detail = anyWet && amount ? `All four expect ${amount} ${dayWord}, ${highs}.` : `Dry ${dayWord} in all four, ${highs}.`
  } else if (level === 'medium') {
    headline = 'Mostly agree'
    detail = anyWet
      ? `${wetVotes} of ${counted.length} expect precipitation ${dayWord}${amount ? ` (${amount})` : ''}; ${highs}.`
      : `Dry ${dayWord}, but ${highs}.`
  } else {
    headline = 'Models split'
    detail = anyWet
      ? `Only ${wetVotes} of ${counted.length} expect precipitation ${dayWord}${amount ? ` (up to ${amount.replace(/^[\d.]+–/, '')})` : ''}; ${highs}.`
      : `Big spread in ${dayWord}'s temperatures (${highs}). Expect changes.`
  }
  return { level, headline, detail, day: useTomorrow ? 'tomorrow' : 'today', hiRange, precipRange, snowRange, wetVotes, models }
}
