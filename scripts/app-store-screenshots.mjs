// App Store screenshots of the live app UI (solaraweather.com), at Apple's required sizes.
// Ads are blocked (the iPhone/iPad app shows none). Run by .github/workflows/app-store-screenshots.yml.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.SOLARA_URL || 'https://solaraweather.com'
const PLACE = { latitude: 52.1332, longitude: -106.67, accuracy: 30 } // Saskatoon
const DEVICES = [
  { dir: 'iphone-6.9', width: 440, height: 956, scale: 3, mobile: true },   // 1320 × 2868
  { dir: 'ipad-13', width: 1032, height: 1376, scale: 2, mobile: true },    // 2064 × 2752
]
const PAGES = [
  ['01-home', '/'],
  ['02-radar', '/radar'],
  ['03-earth', '/globe'],
  ['04-stargaze', '/stargaze'],
  ['05-storm', '/chase'],
  ['06-explore', '/explore'],
]

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] })
for (const d of DEVICES) {
  mkdirSync(`app-store/screenshots/${d.dir}`, { recursive: true })
  const ctx = await browser.newContext({
    viewport: { width: d.width, height: d.height }, deviceScaleFactor: d.scale, isMobile: d.mobile, hasTouch: true,
    colorScheme: 'dark', geolocation: PLACE, permissions: ['geolocation'], locale: 'en-CA', timezoneId: 'America/Regina',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  })
  await ctx.route(/googlesyndication|doubleclick|adservice|googletagservices|cloudflareinsights/, (r) => r.abort())
  const page = await ctx.newPage()
  for (const [name, path] of PAGES) {
    try {
      await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}nointro=1`, { waitUntil: 'networkidle', timeout: 60000 })
    } catch { /* radar keeps streaming; take what's there */ }
    await page.waitForTimeout(9000)
    await page.screenshot({ path: `app-store/screenshots/${d.dir}/${name}.png` })
    console.log('saved', d.dir, name)
  }
  await ctx.close()
}
await browser.close()
