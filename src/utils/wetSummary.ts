import type { WeatherData } from '../api/types'
import { detectLocale } from '../i18n/messages'
import type { Units } from './format'
import {
  formatPrecipAmount,
  formatSnowAmount,
  parseWeatherLocal,
  precipUnit,
  snowUnit,
} from './format'
import { resolvePrecipKind } from './precipKind'

export interface WetSummary {
  title: string
  detail: string
  umbrella: boolean
  level: 'dry' | 'maybe' | 'wet'
}

/** Plain-language “will I get wet?” for the next ~12 hours (EN / FR) */
export function willIGetWet(weather: WeatherData, units: Units = 'metric'): WetSummary {
  const fr = detectLocale() === 'fr'
  const h = weather.hourly
  const tz = weather.timezone
  const now = Date.now()
  const kind = resolvePrecipKind(
    weather.current?.temperature_2m ?? 10,
    weather.current?.weather_code ?? 0,
    true,
  )
  const precipWord =
    kind === 'snow' ? (fr ? 'neige' : 'snow') : kind === 'mix' ? (fr ? 'mélange' : 'mix') : fr ? 'pluie' : 'rain'
  const snowy = kind === 'snow'
  const amtUnit = snowy ? snowUnit(units) : precipUnit(units)
  const fmtAmt = (n: number) =>
    snowy ? formatSnowAmount(n, units) : formatPrecipAmount(n, units)

  // Wording that fits the season: no umbrellas when it's snowing or freezing
  const mix = kind === 'mix'
  const W = fr
    ? {
        dryTitle: snowy ? 'Pas de neige prévue' : mix ? 'Devrait rester sec' : 'Vous devriez rester au sec',
        chance: snowy ? 'neige' : mix ? 'précipitations' : 'pluie',
        dryTail: snowy ? 'Pas de nouvelle neige en vue.' : mix ? 'Pas de pluie verglaçante prévue.' : 'Laissez le parapluie.',
        nowTitle: snowy ? 'Il neige maintenant' : mix ? 'Mélange hivernal maintenant' : 'Vous vous mouillez maintenant',
        soonTitle: snowy ? 'Neige possible bientôt' : mix ? 'Mélange hivernal possible bientôt' : 'Risque de vous mouiller bientôt',
        gear: snowy ? 'Habillez-vous chaudement et prévoyez plus de temps sur la route.' : mix ? 'Routes glissantes possibles, allez-y doucement.' : 'Prenez un manteau ou un parapluie.',
        gearSoon: snowy ? 'habillez-vous chaudement et surveillez les routes.' : mix ? 'attention aux routes glissantes.' : 'gardez un petit parapluie.',
        thenTitle: (h: number) => (snowy ? `Calme ~${h} h, puis de la neige` : `Sec ~${h} h, puis attention`),
        showers: snowy ? 'averses de neige' : mix ? 'averses hivernales' : 'averses',
        thenTail: snowy || mix ? 'Attention aux routes glissantes ensuite.' : 'Parapluie ensuite si vous êtes encore dehors.',
        mostlyDetail: (p: number) =>
          snowy || mix
            ? `Pas de signal fort, mais le risque culmine vers ${p} %. Quelques flocons restent possibles.`
            : `Pas de signal fort, mais le risque culmine vers ${p} %. Parapluie optionnel.`,
      }
    : {
        dryTitle: snowy ? 'No snow expected' : mix ? 'Should stay dry' : 'You should stay dry',
        chance: snowy ? 'snow' : mix ? 'precip' : 'rain',
        dryTail: snowy ? 'No new snow on the way.' : mix ? 'No sleet or freezing rain expected.' : 'Leave the umbrella.',
        nowTitle: snowy ? 'Snowing now' : mix ? 'Wintry mix now' : 'Getting wet now',
        soonTitle: snowy ? 'Snow possible soon' : mix ? 'Wintry mix possible soon' : 'You might get wet soon',
        gear: snowy ? 'Dress warm and allow extra travel time.' : mix ? 'Roads may get slippery, so take it slow.' : 'Grab a jacket or umbrella.',
        gearSoon: snowy ? 'dress warm and watch the roads.' : mix ? 'watch for slippery roads.' : 'keep a compact umbrella handy.',
        thenTitle: (h: number) => (snowy ? `Quiet for ~${h}h, then snow` : `Dry for ~${h}h, then watch it`),
        showers: snowy ? 'flurries' : mix ? 'wintry showers' : 'showers',
        thenTail: snowy || mix ? 'Watch for slick roads after that.' : 'Umbrella after that if you’re still out.',
        mostlyDetail: (p: number) =>
          snowy || mix
            ? `No solid ${snowy ? 'snow' : 'precip'} signal, but chances peak around ${p}%. A few flurries can’t be ruled out.`
            : `No solid rain signal, but chances peak around ${p}%. Optional umbrella if you hate surprises.`,
      }

  type Slot = { ms: number; mm: number; pop: number; label: string }
  const slots: Slot[] = []

  for (let i = 0; i < h.time.length && slots.length < 12; i++) {
    const ms = parseWeatherLocal(h.time[i], tz)
    if (ms + 60 * 60 * 1000 < now) continue
    const label = new Date(ms).toLocaleTimeString(undefined, {
      hour: 'numeric',
      timeZone: tz,
    })
    slots.push({
      ms,
      mm: snowy
        ? (h.snowfall[i] ?? h.precipitation[i] ?? 0)
        : (h.precipitation[i] ?? 0),
      pop: h.precipitation_probability[i] ?? 0,
      label,
    })
  }

  if (!slots.length) {
    return {
      title: fr ? 'Difficile à dire' : 'Hard to say',
      detail: fr
        ? 'Pas assez de données horaires pour un risque d’humidité.'
        : 'Not enough hourly data for a wetness forecast yet.',
      umbrella: false,
      level: 'maybe',
    }
  }

  const wetIdx = slots.findIndex((s) => s.mm >= 0.2 || s.pop >= 50)
  const heavyIdx = slots.findIndex((s) => s.mm >= 1.5 || s.pop >= 70)
  const maxPop = Math.max(...slots.map((s) => s.pop))
  const totalMm = slots.reduce((a, s) => a + s.mm, 0)
  const first = slots[0]

  if (wetIdx < 0 && maxPop < 30 && totalMm < 0.3) {
    return {
      title: W.dryTitle,
      detail: fr
        ? `Semble sec jusqu’à environ ${slots[slots.length - 1].label}. Risque de ${W.chance} max seulement ${maxPop} %. ${W.dryTail}`
        : `Looks dry through about ${slots[slots.length - 1].label}. Max ${W.chance} chance only ${maxPop}%. ${W.dryTail}`,
      umbrella: false,
      level: 'dry',
    }
  }

  if (wetIdx === 0 || first.mm >= 0.2) {
    const amt = `~${fmtAmt(first.mm)} ${amtUnit}`
    return {
      title: heavyIdx === 0 ? W.nowTitle : W.soonTitle,
      detail:
        first.mm >= 0.2
          ? fr
            ? `${precipWord} dans l’heure (${amt}). ${W.gear}`
            : `${precipWord[0].toUpperCase()}${precipWord.slice(1)} in the next hour (${amt}). ${W.gear}`
          : fr
            ? `${first.pop} % de risque dans l’heure, ${W.gearSoon}`
            : `${first.pop}% chance in the next hour, so ${W.gearSoon}`,
      umbrella: !snowy && !mix,
      level: first.mm >= 1 || first.pop >= 60 ? 'wet' : 'maybe',
    }
  }

  if (wetIdx > 0) {
    const when = slots[wetIdx]
    const hours = Math.max(1, Math.round((when.ms - now) / 3600000))
    const dryUntil = when.label
    return {
      title: W.thenTitle(hours),
      detail: fr
        ? `Restez au sec jusqu’à environ ${dryUntil}, puis ${
            when.mm >= 0.5
              ? `attendez-vous à de la ${precipWord}`
              : `${when.pop} % de risque d’${W.showers}`
          }. ${W.thenTail}`
        : `${snowy || mix ? 'Dry' : 'Stay dry'} until around ${dryUntil}, then ${
            when.mm >= 0.5 ? `expect ${precipWord}` : `${when.pop}% chance of ${W.showers}`
          }. ${W.thenTail}`,
      umbrella: !snowy && !mix && hours <= 4,
      level: heavyIdx >= 0 ? 'wet' : 'maybe',
    }
  }

  return {
    title: fr ? 'Surtout sec, faible risque' : 'Mostly dry, small chance',
    detail: W.mostlyDetail(maxPop),
    umbrella: !snowy && !mix && maxPop >= 40,
    level: 'maybe',
  }
}
