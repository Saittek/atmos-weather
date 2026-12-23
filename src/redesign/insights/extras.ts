import { useEffect, useState } from 'react'
import { DEFAULT_ACTIVITIES } from './activities'

/** Per-device settings for the Solara extras */
export interface Extras {
  activities: string[]
  /** 7 AM "what to wear" notification */
  morningNote: boolean
  /** Evening notification when the northern lights are likely */
  auroraAlerts: boolean
  /** Evening notification when it's cold enough to plug in */
  plugAlerts: boolean
  /** Soft rain / wind / snow ambience */
  sounds: boolean
  /** Haptic tap when lightning flashes in the storm sky */
  thunderHaptics: boolean
  /** Lock Screen countdown when rain or snow is about to start */
  liveActivity: boolean
  /** Frost, raindrops on the glass, heat shimmer, the horizon, northern lights and fireworks */
  skyEffects: boolean
  /** Heads-up 20 minutes before golden hour when the sky looks clear */
  goldenHour: boolean
  /** Colour the big temperature by how hot or cold it is (off: white) */
  tempColour: boolean
}

const KEY = 'solara-extras-v1'
const DEFAULTS: Extras = {
  activities: DEFAULT_ACTIVITIES,
  morningNote: false,
  auroraAlerts: false,
  plugAlerts: false,
  sounds: false,
  thunderHaptics: true,
  liveActivity: true,
  skyEffects: true,
  goldenHour: false,
  tempColour: true,
}

export function readExtras(): Extras {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Extras>) }
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS }
}

export function writeExtras(next: Extras) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('solara-extras', { detail: next }))
}

export function useExtras(): [Extras, (patch: Partial<Extras>) => void] {
  const [x, setX] = useState<Extras>(readExtras)
  useEffect(() => {
    const on = (e: Event) => setX((e as CustomEvent<Extras>).detail)
    window.addEventListener('solara-extras', on)
    return () => window.removeEventListener('solara-extras', on)
  }, [])
  return [x, (patch) => writeExtras({ ...readExtras(), ...patch })]
}

/** One-line clothing suggestion from "feels like" (°C), wind (km/h) and precipitation */
export function whatToWear(feels: number, wind: number, pop: number, snowy: boolean): string {
  const wet = pop >= 50 ? (snowy ? ' and snow boots' : ' and a rain jacket') : pop >= 30 ? (snowy ? ', boots handy' : ', umbrella handy') : ''
  if (feels <= -35) return `Full winter gear: parka, insulated pants, face cover, mitts${wet}`
  if (feels <= -25) return `Parka, toque, scarf over your face and warm mitts${wet}`
  if (feels <= -15) return `Winter coat, toque and gloves${wet}`
  if (feels <= -5) return `Warm coat and gloves${wind >= 25 ? ', and something for the wind' : ''}${wet}`
  if (feels <= 5) return `Jacket and a warm layer${wet}`
  if (feels <= 14) return `Light jacket or sweater${wet}`
  if (feels <= 22) return `T-shirt weather with a light layer for later${wet}`
  if (feels <= 29) return `Shorts and a T-shirt, and sunscreen${wet}`
  return `Light, loose clothes, sunscreen and water${wet}`
}
