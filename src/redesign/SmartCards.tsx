import { useEffect, useMemo, useState } from 'react'
import type { LocationResult, WeatherData } from '../api/types'
import type { Units } from '../utils/format'
import { ACTIVITIES, bestWindow } from './insights/activities'
import { auroraTonight, fetchKpForecast, type AuroraChance, type KpForecastRow } from './insights/aurora'
import { fetchModelDays, judgeConfidence, type Confidence, type ModelDay } from './insights/confidence'
import { useExtras } from './insights/extras'
import { fetchRecentActuals, logForecast, scoreForecasts, type Scoreboard } from './insights/history'
import { winterInsights, type Insight } from './insights/winter'

export type ExtraSheet = 'models' | 'almanac' | 'trip' | 'extras' | 'share'

const t = (c: number, units: Units) => Math.round(units === 'imperial' ? (c * 9) / 5 + 32 : c)

/* ---------- small icons ---------- */
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
export function XIcon({ name, size = 22 }: { name: string; size?: number }) {
  const s = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true as const }
  switch (name) {
    case 'frost':
      return <svg {...s} {...P}><path d="M12 2v20M4.9 6l14.2 12M19.1 6 4.9 18M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" /></svg>
    case 'plug':
      return <svg {...s} {...P}><path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5" /></svg>
    case 'windshield':
      return <svg {...s} {...P}><path d="M3 15l2.5-7a2 2 0 0 1 1.9-1.4h9.2A2 2 0 0 1 18.5 8L21 15M3 15h18v3H3zM8 10.5l2.5 2.5M12 9.5l3 3" /></svg>
    case 'ice':
      return <svg {...s} {...P}><path d="M3 18h18M5 18c1.5-2 3-2 4.5 0s3 2 4.5 0 3-2 4.5 0M12 3v9M9 6l3 3 3-3" /></svg>
    case 'blowing':
      return <svg {...s} {...P}><path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7" /><circle cx="19" cy="7" r="0.6" fill="currentColor" /><circle cx="14" cy="20" r="0.6" fill="currentColor" /></svg>
    case 'aurora':
      return <svg {...s} {...P}><path d="M3 18c3-9 6-12 9-12s6 3 9 12M6 18c2-6 4-8 6-8s4 2 6 8" /><path d="M2 21h20" /></svg>
    case 'models':
      return <svg {...s} {...P}><path d="M4 19V11M10 19V5M16 19v-6M22 19H2" /></svg>
    case 'time':
      return <svg {...s} {...P}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
    case 'route':
      return <svg {...s} {...P}><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h6.5a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7H16" /></svg>
    case 'book':
      return <svg {...s} {...P}><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7M8 11h7" /></svg>
    case 'share':
      return <svg {...s} {...P}><path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
    case 'sliders':
      return <svg {...s} {...P}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
    case 'target':
      return <svg {...s} {...P}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" fill="currentColor" /></svg>
    default:
      return <svg {...s} {...P}><circle cx="12" cy="12" r="9" /></svg>
  }
}

function InsightCard({ x }: { x: Insight }) {
  return (
    <div className={`sx-card sx-glass sx-insight is-${x.tone}`}>
      <span className="sx-insight-ico"><XIcon name={x.icon} /></span>
      <span>
        <strong>{x.title}</strong>
        <span className="sx-insight-d">{x.detail}</span>
      </span>
    </div>
  )
}

export interface SmartData {
  confidence: Confidence | null
  modelDays: ModelDay[][] | null
  aurora: AuroraChance | null
  score: Scoreboard | null
}

/** Load the network-backed insights for a place (models, Kp forecast, recent actuals) */
export function useSmartData(w: WeatherData | null, loc: LocationResult | null, units: Units): SmartData {
  const [modelDays, setModelDays] = useState<ModelDay[][] | null>(null)
  const [kp, setKp] = useState<KpForecastRow[] | null>(null)
  const [score, setScore] = useState<Scoreboard | null>(null)
  const lat = loc?.latitude
  const lon = loc?.longitude

  useEffect(() => {
    if (lat == null || lon == null) return
    let live = true
    setModelDays(null)
    fetchModelDays(lat, lon).then((d) => live && setModelDays(d)).catch(() => live && setModelDays(null))
    fetchKpForecast().then((k) => live && setKp(k)).catch(() => live && setKp(null))
    return () => {
      live = false
    }
  }, [lat, lon])

  useEffect(() => {
    if (!w || lat == null || lon == null) return
    logForecast(w, lat, lon)
    let live = true
    fetchRecentActuals(lat, lon, 14)
      .then((a) => live && setScore(scoreForecasts(lat, lon, a)))
      .catch(() => live && setScore(null))
    return () => {
      live = false
    }
  }, [w, lat, lon])

  const fmt = (c: number) => `${t(c, units)}°`
  const confidence = useMemo(() => (modelDays ? judgeConfidence(modelDays, fmt) : null), [modelDays, units]) // eslint-disable-line react-hooks/exhaustive-deps
  const aurora = useMemo(
    () => (w && kp && lat != null && lon != null ? auroraTonight(w, lat, lon, kp) : null),
    [w, kp, lat, lon],
  )
  return { confidence, modelDays, aurora, score }
}

export function SmartCards({
  w,
  units,
  data,
  onOpen,
}: {
  w: WeatherData
  units: Units
  data: SmartData
  onOpen: (s: ExtraSheet) => void
}) {
  const [extras] = useExtras()
  const fmt = (c: number) => `${t(c, units)}°`
  const winter = useMemo(
    () => winterInsights(w, fmt, Date.now(), (k) => (units === 'imperial' ? `${Math.round(k * 0.621)} mph` : `${Math.round(k)} km/h`)),
    [w, units], // eslint-disable-line react-hooks/exhaustive-deps
  ) // eslint-disable-line react-hooks/exhaustive-deps
  const windows = useMemo(
    () =>
      extras.activities
        .map((id) => ACTIVITIES.find((a) => a.id === id))
        .filter((a): a is (typeof ACTIVITIES)[number] => Boolean(a))
        .map((a) => ({ a, best: bestWindow(w, a, fmt) })),
    [w, units, extras.activities], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const { confidence, aurora, score } = data
  const auroraCard: Insight | null =
    aurora && aurora.level !== 'none' && aurora.level !== 'low'
      ? { id: 'aurora', icon: 'aurora', tone: aurora.level === 'possible' ? 'info' : 'warn', title: aurora.title, detail: aurora.detail }
      : null
  const heads = [...winter, ...(auroraCard ? [auroraCard] : [])]

  return (
    <div className="sx-smart">
      {heads.length > 0 && (
        <section className={`sx-insights is-n${Math.min(heads.length, 5)}`} aria-label="Heads-up">
          {heads.map((x) => (
            <InsightCard key={x.id} x={x} />
          ))}
        </section>
      )}

      <div className={`sx-smart-row${windows.length > 0 ? ' has-best' : ''}`}>
      <div className="sx-smart-col">
      {confidence && (
        <button type="button" className={`sx-card sx-glass sx-conf is-${confidence.level}`} onClick={() => onOpen('models')}>
          <span className="sx-conf-meter" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <i key={i} className={i < (confidence.level === 'high' ? 3 : confidence.level === 'medium' ? 2 : 1) ? 'on' : ''} />
            ))}
          </span>
          <span className="sx-conf-text">
            <span className="sx-label">How sure is the forecast?</span>
            <strong>{confidence.headline}</strong>
            <span className="sx-insight-d">{confidence.detail}</span>
          </span>
        </button>
      )}

      {score?.yesterday && (
        <button type="button" className="sx-card sx-glass sx-score" onClick={() => onOpen('almanac')}>
          <XIcon name="target" />
          <span>
            <span className="sx-label">How Solara did yesterday</span>
            <strong>
              {Math.abs(Math.round(score.yesterday.forecastHi - score.yesterday.actualHi)) === 0
                ? `High was spot on at ${fmt(score.yesterday.actualHi)}`
                : `High was ${fmt(score.yesterday.actualHi)}, forecast said ${fmt(score.yesterday.forecastHi)}`}
            </strong>
            {score.avgError != null && score.days >= 3 && (
              <span className="sx-insight-d">
                Off by {(units === 'imperial' ? score.avgError * 1.8 : score.avgError).toFixed(1)}° on average over {score.days} days
              </span>
            )}
          </span>
        </button>
      )}
      </div>

      {windows.length > 0 && (
        <section className="sx-card sx-glass sx-best" aria-label="Best time today">
          <div className="sx-days-head">
            <span className="sx-label">Best time {new Date().getHours() >= 20 ? 'tomorrow' : 'today'}</span>
            <button type="button" className="sx-link" onClick={() => onOpen('extras')}>
              Edit
            </button>
          </div>
          {windows.map(({ a, best }) => (
            <div key={a.id} className="sx-best-row">
              <span className="sx-best-emoji" aria-hidden="true">{a.emoji}</span>
              <span className="sx-best-main">
                <strong>{a.name}</strong>
                <span>{!best ? 'No good window today' : best.verdict === 'poor' ? `Rough all day. Least bad: ${best.reason}` : best.reason}</span>
              </span>
              {best && best.verdict !== 'poor' && <span className={`sx-verdict is-${best.verdict}`}>{best.verdict[0].toUpperCase() + best.verdict.slice(1)}</span>}
            </div>
          ))}
        </section>
      )}


      </div>

      <section className="sx-tools" aria-label="Tools">
        <button type="button" className="sx-tool sx-glass" onClick={() => onOpen('trip')}>
          <XIcon name="route" />
          <span>Drive check</span>
        </button>
        <button type="button" className="sx-tool sx-glass" onClick={() => onOpen('almanac')}>
          <XIcon name="book" />
          <span>Almanac</span>
        </button>
        <button type="button" className="sx-tool sx-glass" onClick={() => onOpen('share')}>
          <XIcon name="share" />
          <span>Share sky</span>
        </button>
        <button type="button" className="sx-tool sx-glass" onClick={() => onOpen('extras')}>
          <XIcon name="sliders" />
          <span>Personalize</span>
        </button>
      </section>
    </div>
  )
}
