/** Draw a shareable "today's sky" picture (1080 × 1350) from the current scene and forecast. */
import { SCENES, type SceneKey } from '../scene'
import { rnd } from '../scene'

export interface ShareInfo {
  scene: SceneKey
  place: string
  temp: string
  label: string
  hiLo: string
  line?: string
  /** A highlighted moment ("First snow of the season") drawn as a gold pill */
  badge?: string
}

function stops(bg: string): string[] {
  return [...bg.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0])
}

export async function drawShareCard(info: ShareInfo): Promise<Blob> {
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const spec = SCENES[info.scene]
  const cols = stops(spec.bg)
  const grad = g.createLinearGradient(0, 0, 0, H)
  cols.forEach((col, i) => grad.addColorStop(i / Math.max(1, cols.length - 1), col))
  g.fillStyle = grad
  g.fillRect(0, 0, W, H)

  // Sun / moon glow
  if (spec.sun || spec.moon) {
    const x = W - 220
    const y = 250
    const glow = g.createRadialGradient(x, y, 0, x, y, 420)
    glow.addColorStop(0, spec.sun ? 'rgba(255,215,106,0.55)' : 'rgba(201,214,255,0.35)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)
    g.fillStyle = spec.sun ? '#FFE9A8' : '#EEF2FF'
    g.beginPath()
    g.arc(x, y, spec.sun ? 90 : 70, 0, Math.PI * 2)
    g.fill()
    if (spec.moon) {
      g.fillStyle = cols[0] ?? '#0a0f24'
      g.beginPath()
      g.arc(x + 36, y - 26, 66, 0, Math.PI * 2)
      g.fill()
    }
  }
  if (spec.stars) {
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + rnd(i, 1) * 0.6})`
      g.fillRect(rnd(i, 2) * W, rnd(i, 3) * H * 0.7, 2.5, 2.5)
    }
  }
  // Soft clouds
  g.filter = 'blur(60px)'
  for (let i = 0; i < Math.min(6, spec.clouds); i++) {
    g.fillStyle = spec.darkClouds ? 'rgba(10,18,32,0.45)' : 'rgba(255,255,255,0.22)'
    g.beginPath()
    g.ellipse(rnd(i, 4) * W, 120 + rnd(i, 5) * 520, 380, 150, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.filter = 'none'
  if (spec.snow) {
    for (let i = 0; i < (spec.snow === 'heavy' ? 420 : 220); i++) {
      g.fillStyle = `rgba(255,255,255,${0.45 + rnd(i, 6) * 0.5})`
      g.beginPath()
      g.arc(rnd(i, 7) * W, rnd(i, 8) * H, 2 + rnd(i, 9) * 5, 0, Math.PI * 2)
      g.fill()
    }
  }
  if (spec.rain) {
    g.strokeStyle = 'rgba(191,217,255,0.35)'
    g.lineWidth = 2.5
    for (let i = 0; i < (spec.rain === 'light' ? 160 : 320); i++) {
      const x = rnd(i, 10) * (W + 100)
      const y = rnd(i, 11) * H
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - 14, y + 46)
      g.stroke()
    }
  }
  const shade = g.createLinearGradient(0, H * 0.45, 0, H)
  shade.addColorStop(0, 'rgba(0,0,0,0)')
  shade.addColorStop(1, 'rgba(0,0,0,0.35)')
  g.fillStyle = shade
  g.fillRect(0, 0, W, H)

  // Text
  g.fillStyle = '#fff'
  g.shadowColor = 'rgba(0,0,0,0.25)'
  g.shadowBlur = 18
  const font = '-apple-system, "SF Pro Display", "Inter", system-ui, sans-serif'
  g.font = `600 58px ${font}`
  g.fillText(info.place, 80, 150)
  g.font = `200 330px ${font}`
  g.fillText(info.temp, 64, 470)
  g.font = `600 64px ${font}`
  g.fillText(info.label, 80, 580)
  g.font = `500 44px ${font}`
  g.globalAlpha = 0.85
  g.fillText(info.hiLo, 80, 650)
  g.globalAlpha = 1
  if (info.badge) {
    g.shadowBlur = 0
    g.font = `700 44px ${font}`
    const text = `✦  ${info.badge}`
    const bw = g.measureText(text).width + 64
    const by = H - 470
    g.fillStyle = 'rgba(255, 196, 100, 0.28)'
    g.strokeStyle = 'rgba(255, 214, 140, 0.8)'
    g.lineWidth = 3
    g.beginPath()
    if (typeof g.roundRect === 'function') g.roundRect(80, by, Math.min(bw, W - 160), 84, 42)
    else g.rect(80, by, Math.min(bw, W - 160), 84)
    g.fill()
    g.stroke()
    g.fillStyle = '#ffe2a6'
    g.fillText(text, 112, by + 57)
    g.fillStyle = '#fff'
    g.shadowBlur = 18
  }
  if (info.line) {
    g.font = `500 42px ${font}`
    const words = info.line.split(' ')
    let row = ''
    let y = H - 330
    for (const word of words) {
      const test = row ? `${row} ${word}` : word
      if (g.measureText(test).width > W - 160 && row) {
        g.fillText(row, 80, y)
        row = word
        y += 58
      } else row = test
    }
    if (row) g.fillText(row, 80, y)
  }
  // Wordmark
  g.shadowBlur = 0
  g.fillStyle = '#060a22'
  g.beginPath()
  g.arc(110, H - 110, 30, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = '#FFC765'
  g.lineWidth = 5
  g.stroke()
  g.fillStyle = '#fff'
  g.font = `700 40px ${font}`
  g.fillText('Solara', 160, H - 96)
  g.globalAlpha = 0.7
  g.font = `500 32px ${font}`
  g.fillText('solaraweather.com', W - 80 - g.measureText('solaraweather.com').width, H - 98)
  g.globalAlpha = 1

  return await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'))
}

/** Share with the system sheet when possible; otherwise hand back a URL to show/save */
export async function shareSky(info: ShareInfo): Promise<{ shared: boolean; url?: string }> {
  const blob = await drawShareCard(info)
  const file = new File([blob], `Solara ${info.place}.png`, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: `${info.place} weather`, text: `${info.temp} and ${info.label.toLowerCase()} in ${info.place}` })
      return { shared: true }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return { shared: true }
    }
  }
  return { shared: false, url: URL.createObjectURL(blob) }
}
