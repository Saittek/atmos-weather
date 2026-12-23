/**
 * Optional sky sounds, synthesised with Web Audio (no files): rain, wind, snow hush, and a
 * thunder rumble shortly after each lightning flash in the storm sky.
 */
import type { SceneKey } from '../scene'

type Layer = { gain: GainNode; stop: () => void }

let ctx: AudioContext | null = null
let master: GainNode | null = null
let layers: Layer[] = []
let current: SceneKey | null = null
let onBolt: (() => void) | null = null

function noiseBuffer(ac: AudioContext, kind: 'white' | 'brown'): AudioBuffer {
  const len = ac.sampleRate * 4
  const buf = ac.createBuffer(1, len, ac.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    if (kind === 'white') d[i] = w
    else {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.5
    }
  }
  return buf
}

function noiseLayer(ac: AudioContext, kind: 'white' | 'brown', filters: BiquadFilterNode[], level: number, wobble = 0): Layer {
  const src = ac.createBufferSource()
  src.buffer = noiseBuffer(ac, kind)
  src.loop = true
  const gain = ac.createGain()
  gain.gain.value = 0
  let node: AudioNode = src
  for (const f of filters) {
    node.connect(f)
    node = f
  }
  node.connect(gain)
  gain.connect(master!)
  src.start()
  gain.gain.linearRampToValueAtTime(level, ac.currentTime + 2.5)
  let lfo: OscillatorNode | null = null
  if (wobble > 0) {
    lfo = ac.createOscillator()
    lfo.frequency.value = 0.08 + Math.random() * 0.07
    const depth = ac.createGain()
    depth.gain.value = level * wobble
    lfo.connect(depth)
    depth.connect(gain.gain)
    lfo.start()
  }
  return {
    gain,
    stop: () => {
      const t = ac.currentTime
      gain.gain.cancelScheduledValues(t)
      gain.gain.setValueAtTime(gain.gain.value, t)
      gain.gain.linearRampToValueAtTime(0, t + 1.5)
      window.setTimeout(() => {
        try {
          src.stop()
          lfo?.stop()
        } catch {
          /* already stopped */
        }
      }, 1700)
    },
  }
}

function filter(ac: AudioContext, type: BiquadFilterType, freq: number, q = 0.7) {
  const f = ac.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  return f
}

function thunder(ac: AudioContext) {
  const src = ac.createBufferSource()
  src.buffer = noiseBuffer(ac, 'brown')
  const lp = filter(ac, 'lowpass', 140 + Math.random() * 80)
  const g = ac.createGain()
  const t = ac.currentTime + 0.6 + Math.random() * 1.6 // sound lags the flash
  g.gain.setValueAtTime(0, ac.currentTime)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(0.9, t + 0.15)
  g.gain.exponentialRampToValueAtTime(0.25, t + 1.2)
  g.gain.exponentialRampToValueAtTime(0.001, t + 3.5 + Math.random() * 2)
  src.connect(lp)
  lp.connect(g)
  g.connect(master!)
  src.start(ac.currentTime, Math.random() * 2)
  src.stop(t + 6)
}

function build(ac: AudioContext, scene: SceneKey): Layer[] {
  switch (scene) {
    case 'rain':
      return [noiseLayer(ac, 'white', [filter(ac, 'highpass', 900), filter(ac, 'lowpass', 6000)], 0.12, 0.25)]
    case 'heavyrain':
      return [
        noiseLayer(ac, 'white', [filter(ac, 'highpass', 600), filter(ac, 'lowpass', 7000)], 0.22, 0.2),
        noiseLayer(ac, 'brown', [filter(ac, 'lowpass', 500)], 0.12, 0.3),
      ]
    case 'severe':
      return [
        noiseLayer(ac, 'white', [filter(ac, 'highpass', 500), filter(ac, 'lowpass', 7500)], 0.26, 0.2),
        noiseLayer(ac, 'brown', [filter(ac, 'lowpass', 300)], 0.2, 0.4),
      ]
    case 'storm':
      return [
        noiseLayer(ac, 'white', [filter(ac, 'highpass', 700), filter(ac, 'lowpass', 6500)], 0.18, 0.3),
        noiseLayer(ac, 'brown', [filter(ac, 'lowpass', 350)], 0.14, 0.5),
      ]
    case 'blizzard':
      return [
        noiseLayer(ac, 'white', [filter(ac, 'bandpass', 500), filter(ac, 'lowpass', 2500)], 0.14, 0.35),
        noiseLayer(ac, 'brown', [filter(ac, 'lowpass', 700), filter(ac, 'highpass', 90)], 0.18, 0.5),
      ]
    case 'snow':
    case 'heavysnow':
      return [noiseLayer(ac, 'brown', [filter(ac, 'lowpass', 700), filter(ac, 'highpass', 90)], scene === 'heavysnow' ? 0.16 : 0.09, 0.6)]
    case 'fog':
    case 'cloudy':
      return [noiseLayer(ac, 'brown', [filter(ac, 'lowpass', 450)], 0.07, 0.7)]
    default:
      return [noiseLayer(ac, 'brown', [filter(ac, 'lowpass', 380)], 0.04, 0.8)]
  }
}

/** Start (or switch) the ambience for a sky scene. Must first be called from a user tap. */
export function playAmbience(scene: SceneKey) {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new AC()
      master = ctx.createGain()
      master.gain.value = 0.8
      master.connect(ctx.destination)
    }
    void ctx.resume()
    if (current === scene && layers.length) return
    layers.forEach((l) => l.stop())
    layers = build(ctx, scene)
    current = scene
    if (!onBolt) {
      onBolt = () => {
        if (ctx && (current === 'storm' || current === 'severe' || current === 'heavyrain')) thunder(ctx)
      }
      window.addEventListener('sx-lightning', onBolt)
    }
  } catch {
    /* Web Audio unavailable */
  }
}

export function stopAmbience() {
  layers.forEach((l) => l.stop())
  layers = []
  current = null
  if (onBolt) {
    window.removeEventListener('sx-lightning', onBolt)
    onBolt = null
  }
  window.setTimeout(() => void ctx?.suspend(), 1800)
}
