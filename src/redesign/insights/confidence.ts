/**
 * Forecast confidence: ask Open-Meteo for the same place from four independent models
 * (Environment Canada GEM, ECMWF, NOAA GFS, DWD ICON) and see how much they agree, for today
 * and for every day of the long-range forecast. Further out, fewer models reach that far
 * (ICON ~7 days, GEM ~10, ECMWF ~15, GFS 16), so later days compare fewer of them.
 */

export const MODELS = [
  { id: 'gem_seamless', name: 'Environment Canada' },
  { id: 'ecmwf_ifs025', name: 'European (ECMWF)' },
  { id: 'gfs_seamless', name: 'US (GFS)' },
  { id: 'icon_seamless', name: 'German (ICON)' },
] as const

export interface ModelDay {
  /** Local date, YYYY-MM-DD */
  date: string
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
  /** Index into the model days (0 = today) */
  dayIndex: number
  /** How the text refers to the day: "today", "tomorrow", "on Saturday" */
  dayWord: string
  /** How many models had a forecast for that day */
  modelCount: number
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
    forecast_days: '16',
    timezone: 'auto',
  })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new Error(`models ${res.status}`)
  const j = (await res.json()) as { daily?: Record<string, (number | null)[]> }
  const d = (j.daily ?? {}) as Record<string, (number | null)[]> & { time?: string[] }
  const dates = (d.time ?? []) as unknown as string[]
  const days: ModelDay[][] = dates.map((date, i) =>
    MODELS.map((m) => ({
      date,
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

const COUNT_WORD = ['none', 'the one', 'both', 'all three', 'all four']

/** "1–3 cm of snow" → "up to 3 cm of snow"; amounts already worded that way stay as they are */
const upTo = (amount: string) => (/^\d/.test(amount) ? `up to ${amount.replace(/^[\d.]+–/, '')}` : amount)

/** How the text names a day: today, tomorrow, or "on Saturday" */
export function dayWordFor(index: number, date: string): string {
  if (index === 0) return 'today'
  if (index === 1) return 'tomorrow'
  return `on ${new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' })}`
}

/**
 * Judge how well the models agree for one day. Only models that reach that far count; with
 * fewer than two there is nothing to compare, so it returns null.
 */
export function judgeDay(days: ModelDay[][], dayIndex: number, fmtTemp: (c: number) => string, dayWord?: string): Confidence | null {
  const all = days[dayIndex]
  if (!all?.length) return null
  const models = all.filter((m) => m.hi != null && Number.isFinite(m.hi))
  if (models.length < 2) return null
  const word = dayWord ?? dayWordFor(dayIndex, all[0].date)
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
  const allWord = COUNT_WORD[models.length] ?? `all ${models.length}`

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
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)
  let headline: string
  let detail: string
  if (level === 'high') {
    headline = 'Models agree'
    detail = anyWet && amount ? `${cap(allWord)} expect ${amount} ${word}, ${highs}.` : `Dry ${word} in ${allWord}, ${highs}.`
  } else if (level === 'medium') {
    headline = 'Mostly agree'
    detail = allWet
      ? `${cap(allWord)} expect ${amount ?? 'precipitation'} ${word}, though the details differ; ${highs}.`
      : anyWet
        ? `${wetVotes} of ${counted.length} expect precipitation ${word}${amount ? ` (${amount})` : ''}; ${highs}.`
        : `Dry ${word}, but ${highs}.`
  } else {
    headline = 'Models split'
    detail = allWet
      ? `${cap(allWord)} expect ${amount ?? 'precipitation'} ${word}, but their temperatures are far apart (${highs}).`
      : anyWet
        ? `Only ${wetVotes} of ${counted.length} expect precipitation ${word}${amount ? ` (${upTo(amount)})` : ''}; ${highs}.`
        : `Big spread in the temperatures ${word} (${highs}). Expect changes.`
  }
  return { level, headline, detail, dayIndex, dayWord: word, modelCount: models.length, hiRange, precipRange, snowRange, wetVotes, models }
}

/** Judge agreement for today, or tomorrow once it's evening (the card on the main page) */
export function judgeConfidence(days: ModelDay[][], fmtTemp: (c: number) => string, now = new Date()): Confidence | null {
  const useTomorrow = now.getHours() >= 17
  return judgeDay(days, useTomorrow ? 1 : 0, fmtTemp, useTomorrow ? 'tomorrow' : 'today')
}
