/**
 * Living-sky scenes for the redesigned home screen.
 * Maps a WMO weather code (+ day/night) to one animated background.
 */

export type SceneKey =
  | 'clear'
  | 'partly'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'heavyrain'
  | 'storm'
  | 'severe'
  | 'snow'
  | 'heavysnow'
  | 'blizzard'
  | 'night'
  | 'partlynight'

export interface SceneSpec {
  /** Sky gradient */
  bg: string
  sun?: boolean
  moon?: boolean
  stars?: boolean
  /** Number of drifting cloud blobs */
  clouds: number
  darkClouds?: boolean
  /** Cloud colour: bright white puffs, grey overcast, dark rain clouds, dim night clouds */
  cloudTone?: 'light' | 'grey' | 'dark' | 'night' | 'severe'
  /** Lots of big clouds without the overcast ceiling (partly cloudy with the sun out) */
  cloudBank?: boolean
  /** A low grey ceiling across the top of the sky (overcast) */
  overcast?: boolean
  rain?: 'light' | 'heavy' | 'storm' | 'severe'
  snow?: 'light' | 'heavy' | 'blizzard'
  fog?: boolean
  lightning?: boolean
  /** Severe storm warning: near-constant lightning and a pulsing red glow at the edges */
  severe?: boolean
  /** Extra whitening near the bottom (fog, whiteout, downpour mist) */
  haze?: number
}

export const SCENES: Record<SceneKey, SceneSpec> = {
  clear: { bg: 'linear-gradient(180deg,#164784 0%,#2361AC 55%,#3874BC 100%)', sun: true, clouds: 0 },
  partly: { bg: 'linear-gradient(180deg,#1C4C86 0%,#2D65A8 55%,#4479B8 100%)', sun: true, clouds: 10, cloudTone: 'light', cloudBank: true },
  cloudy: { bg: 'linear-gradient(180deg,#34445A 0%,#4F6079 60%,#62738E 100%)', clouds: 14, cloudTone: 'grey', overcast: true },
  fog: { bg: 'linear-gradient(180deg,#3C4554 0%,#535D6D 60%,#677080 100%)', clouds: 0, fog: true, haze: 0.26 },
  rain: { bg: 'linear-gradient(180deg,#1D2A3C 0%,#2F415A 60%,#405474 100%)', clouds: 9, darkClouds: true, cloudTone: 'dark', overcast: true, rain: 'light' },
  heavyrain: { bg: 'linear-gradient(180deg,#121A27 0%,#212E44 60%,#2F3F59 100%)', clouds: 9, darkClouds: true, cloudTone: 'dark', overcast: true, rain: 'heavy', haze: 0.14 },
  storm: { bg: 'linear-gradient(180deg,#11131D 0%,#22273C 60%,#323855 100%)', clouds: 9, darkClouds: true, cloudTone: 'dark', overcast: true, rain: 'storm', lightning: true },
  severe: { bg: 'linear-gradient(180deg,#07100D 0%,#17241F 45%,#34463A 100%)', clouds: 10, darkClouds: true, cloudTone: 'severe', overcast: true, rain: 'severe', lightning: true, severe: true, haze: 0.12 },
  snow: { bg: 'linear-gradient(180deg,#30415A 0%,#475B79 60%,#5C7090 100%)', clouds: 8, cloudTone: 'grey', overcast: true, snow: 'light' },
  heavysnow: { bg: 'linear-gradient(180deg,#36465C 0%,#506384 60%,#687B99 100%)', clouds: 8, cloudTone: 'grey', overcast: true, snow: 'heavy', haze: 0.3 },
  blizzard: { bg: 'linear-gradient(180deg,#566579 0%,#7B8AA0 55%,#AEBACA 100%)', clouds: 8, cloudTone: 'grey', overcast: true, snow: 'blizzard', haze: 0.55 },
  night: { bg: 'linear-gradient(180deg,#070B1F 0%,#101A44 60%,#1B295E 100%)', moon: true, stars: true, clouds: 0 },
  partlynight: { bg: 'linear-gradient(180deg,#0A0F24 0%,#151F48 60%,#22305F 100%)', moon: true, stars: true, clouds: 3, cloudTone: 'night' },
}

/** WMO code → scene. Code 44 is Solara's smoke code; shown as haze/fog. */
export function sceneFor(code: number, isDay: boolean): SceneKey {
  switch (code) {
    case 0:
    case 1:
      return isDay ? 'clear' : 'night'
    case 2:
      return isDay ? 'partly' : 'partlynight'
    case 3:
      return 'cloudy'
    case 44:
    case 45:
    case 48:
      return 'fog'
    case 51:
    case 53:
    case 55:
    case 56:
    case 57:
    case 61:
    case 63:
    case 66:
    case 80:
      return 'rain'
    case 65:
    case 67:
    case 81:
    case 82:
      return 'heavyrain'
    case 71:
    case 73:
    case 77:
    case 85:
      return 'snow'
    case 75:
    case 86:
      return 'heavysnow'
    case 95:
    case 96:
      return 'storm'
    case 99:
      return 'severe'
    default:
      return isDay ? 'cloudy' : 'partlynight'
  }
}

/**
 * Snow plus strong wind is a blizzard (Environment Canada: winds of 40 km/h or more with snow
 * cutting visibility). Wind and gusts are in km/h, as Open-Meteo sends them.
 */
export function withWind(scene: SceneKey, windKmh?: number | null, gustKmh?: number | null): SceneKey {
  if (scene !== 'snow' && scene !== 'heavysnow') return scene
  return (windKmh ?? 0) >= 40 || (gustKmh ?? 0) >= 60 ? 'blizzard' : scene
}

/** An active warning for dangerous storms (not a watch) switches the sky to the severe storm. */
export function isSevereWarning(a: { event?: string; severity?: string }): boolean {
  const ev = a.event ?? ''
  if (/watch|statement|advisory/i.test(ev)) return false
  return /tornado|severe thunderstorm|derecho|hurricane|extreme wind/i.test(ev) || (a.severity === 'Extreme' && /storm|thunder|wind/i.test(ev))
}

/** Short human label for a code (used in the forecast lists). */
export function shortLabel(code: number, isDay = true): string {
  const s = sceneFor(code, isDay)
  return {
    clear: 'Sunny',
    partly: 'Partly sunny',
    cloudy: 'Cloudy',
    fog: code === 44 ? 'Smoke' : 'Fog',
    rain: code >= 51 && code <= 57 ? 'Drizzle' : code === 66 ? 'Frz rain' : 'Rain',
    heavyrain: 'Downpour',
    storm: 'Storms',
    severe: 'Severe storm',
    snow: 'Snow',
    heavysnow: 'Heavy snow',
    blizzard: 'Blizzard',
    night: 'Clear',
    partlynight: 'Partly cloudy',
  }[s]
}

/** Deterministic pseudo-random in [0,1) so particles don't jump between renders. */
export function rnd(i: number, seed: number): number {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
  return x - Math.floor(x)
}
