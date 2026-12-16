/**
 * Cron: check the places devices registered for severe alerts and push new ones (no accounts).
 */
import { fetchAlertsForPoint, isNotifiableAlert } from './alerts.js'
import { sendWebPush } from './push-send.js'
import { isApnsConfigured, sendApns } from './apns.js'
import { ensureAlertDevices } from './alert-devices.js'

function parseUserData(raw) {
  try {
    const d = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {}
    return d
  } catch {
    return {}
  }
}

function placeKey(lat, lon) {
  return `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`
}

function parseHm(hm, fallbackMins) {
  if (typeof hm !== 'string' || !/^\d{1,2}:\d{2}$/.test(hm)) return fallbackMins
  const [h, m] = hm.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallbackMins
  return ((h % 24) * 60 + (m % 60) + 24 * 60) % (24 * 60)
}

/** Minutes since midnight in an IANA zone (or device UTC fallback). */
function minutesInZone(date, timeZone) {
  if (!timeZone) {
    return date.getUTCHours() * 60 + date.getUTCMinutes()
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
      timeZone,
    }).formatToParts(date)
    let h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
    if (h === 24) h = 0
    return ((h % 24) * 60 + (m % 60) + 24 * 60) % (24 * 60)
  } catch {
    return date.getUTCHours() * 60 + date.getUTCMinutes()
  }
}

/**
 * Quiet hours in home/place IANA timezone when known.
 * Prefs: quietHoursEnabled, quietStart/End "HH:MM", quietTimezone or homeLocation.timezone
 */
function inQuietHours(data, date = new Date()) {
  if (!data?.quietHoursEnabled) return false
  const start = parseHm(data.quietStart, 22 * 60)
  const end = parseHm(data.quietEnd, 7 * 60)
  const tz =
    (typeof data.quietTimezone === 'string' && data.quietTimezone) ||
    data.homeLocation?.timezone ||
    data.lastLocation?.timezone ||
    null
  const now = minutesInZone(date, tz)
  if (start === end) return false
  if (start < end) return now >= start && now < end
  return now >= start || now < end
}

function shouldSkipForQuiet(data, severity) {
  if (!inQuietHours(data)) return false
  const s = String(severity || '').toLowerCase()
  if (s === 'extreme') return false
  return true
}

/**
 * Lightweight clear-sky night check via Open-Meteo (cloud + precip, next ~12h night).
 * @returns {{ good: boolean, cloud: number, dayKey: string } | null}
 */
async function checkClearSkyNight(lat, lon) {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.searchParams.set('latitude', String(lat))
  url.searchParams.set('longitude', String(lon))
  url.searchParams.set('hourly', 'cloud_cover,precipitation_probability,is_day')
  url.searchParams.set('forecast_hours', '18')
  url.searchParams.set('timezone', 'auto')
  const res = await fetch(url.toString())
  if (!res.ok) return null
  const data = await res.json()
  const clouds = data.hourly?.cloud_cover ?? []
  const pop = data.hourly?.precipitation_probability ?? []
  const isDay = data.hourly?.is_day ?? []
  const nightCloud = []
  let maxPop = 0
  for (let i = 0; i < clouds.length; i++) {
    if (isDay[i] === 1) continue
    nightCloud.push(clouds[i] ?? 100)
    maxPop = Math.max(maxPop, pop[i] ?? 0)
  }
  if (nightCloud.length < 3) return null
  const mean = nightCloud.reduce((a, b) => a + b, 0) / nightCloud.length
  const good = mean <= 40 && maxPop <= 35
  const dayKey = new Date().toISOString().slice(0, 10)
  return { good, cloud: Math.round(mean), dayKey }
}

/**
 * Every few minutes: for each place someone wants alerts for, fetch official alerts and push new
 * ones to the devices that registered that place. Devices are anonymous (see alert-devices.js);
 * there are no accounts.
 * @param {any} env
 */
export async function runAlertPushCron(env) {
  const db = env.DB
  if (!db) return { ok: false, error: 'no db' }
  const webOk = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
  const apnsOk = isApnsConfigured(env)
  if (!webOk && !apnsOk) return { ok: false, error: 'push not configured' }

  await ensureAlertDevices(db)
  // Forget devices that haven't checked in for 90 days
  const stale = new Date(Date.now() - 90 * 24 * 3600_000).toISOString()
  await db.prepare('DELETE FROM alert_devices WHERE updated_at < ?').bind(stale).run()

  const devices = (await db.prepare('SELECT id, kind, token, endpoint, p256dh, auth, places, settings FROM alert_devices').all()).results || []

  /** @type {Map<string, { lat: number, lon: number, name: string, deviceIds: Set<string> }>} */
  const places = new Map()
  /** @type {Map<string, { id: string, key: string, kind: string, token: string|null, sub: any, severeOnly: boolean, data: any }>} */
  const meta = new Map()

  for (const row of devices) {
    const settings = parseUserData(row.settings)
    const locs = parseUserData(row.places)
    if (!Array.isArray(locs) || !locs.length) continue
    meta.set(row.id, {
      id: row.id,
      key: `dev:${row.id}`,
      kind: row.kind,
      token: row.token,
      sub: row.endpoint ? { id: row.id, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth } : null,
      severeOnly: settings.severeMode !== false,
      // quiet-hours helpers read these names
      data: { ...settings, homeLocation: locs[0] },
    })
    for (const loc of locs) {
      const k = placeKey(loc.latitude, loc.longitude)
      if (!places.has(k)) {
        places.set(k, { lat: Number(loc.latitude), lon: Number(loc.longitude), name: String(loc.name || k), deviceIds: new Set() })
      }
      places.get(k).deviceIds.add(row.id)
    }
  }

  // Cap fan-out per cron run
  const placeList = [...places.values()].slice(0, 60)
  let alertsChecked = 0
  let pushes = 0
  let errors = 0
  let clearSkyPushes = 0

  /** Send one payload to one device; drops it if its push address is gone. */
  const deliver = async (dev, payload) => {
    try {
      if (dev.kind === 'web' && dev.sub && webOk) {
        const result = await sendWebPush(env, dev.sub, payload)
        if (result.status === 404 || result.status === 410) {
          await db.prepare('DELETE FROM alert_devices WHERE id = ?').bind(dev.id).run()
          meta.delete(dev.id)
          return false
        }
        return Boolean(result.ok)
      }
      if (dev.kind === 'ios' && dev.token && apnsOk) {
        const result = await sendApns(env, dev.token, payload)
        if (result.status === 410 || result.status === 400) {
          await db.prepare('DELETE FROM alert_devices WHERE id = ?').bind(dev.id).run()
          meta.delete(dev.id)
          return false
        }
        if (!result.ok && !result.skipped) errors++
        return Boolean(result.ok)
      }
    } catch (e) {
      errors++
      console.error('push fail', e)
    }
    return false
  }

  const alreadySent = (dev, key) =>
    db.prepare('SELECT 1 FROM push_sent WHERE user_id = ? AND alert_key = ?').bind(dev.key, key).first()
  const markSent = (dev, key) =>
    db
      .prepare('INSERT OR REPLACE INTO push_sent (user_id, alert_key, sent_at) VALUES (?, ?, ?)')
      .bind(dev.key, key, new Date().toISOString())
      .run()

  for (const place of placeList) {
    // Clear-sky night ping for browsers (stargazing) — once per local evening
    try {
      const webDevs = [...place.deviceIds].map((id) => meta.get(id)).filter((d) => d && d.kind === 'web')
      if (webDevs.length) {
        const clear = await checkClearSkyNight(place.lat, place.lon)
        if (clear?.good) {
          const dayKey = `clearsky:${placeKey(place.lat, place.lon)}:${clear.dayKey}`
          for (const dev of webDevs) {
            if (shouldSkipForQuiet(dev.data, 'Minor')) continue
            if (await alreadySent(dev, dayKey)) continue
            const ok = await deliver(dev, {
              title: 'Solara · clear-ish night',
              body: `${place.name}: clouds ~${clear.cloud}% tonight — good for stargazing?`,
              url: `/stargaze?lat=${place.lat.toFixed(4)}&lon=${place.lon.toFixed(4)}&name=${encodeURIComponent(place.name)}`,
              tag: dayKey,
              urgency: 'normal',
              topic: 'solara-stargaze',
            })
            if (ok) {
              pushes++
              clearSkyPushes++
              await markSent(dev, dayKey)
            }
          }
        }
      }
    } catch (e) {
      errors++
      console.error('clear-sky check fail', e)
    }

    const alerts = await fetchAlertsForPoint(place.lat, place.lon)
    alertsChecked += alerts.length

    for (const id of place.deviceIds) {
      const dev = meta.get(id)
      if (!dev) continue
      for (const alert of alerts) {
        if (!isNotifiableAlert(alert, { severeOnly: dev.severeOnly })) continue
        if (shouldSkipForQuiet(dev.data, alert.severity)) continue
        const alertKey = `${alert.source}:${alert.id}`
        if (await alreadySent(dev, alertKey)) continue
        const ok = await deliver(dev, {
          title: `Solara: ${alert.event}`,
          body: `${alert.headline} · near ${place.name}`,
          url: `/chase?lat=${place.lat.toFixed(4)}&lon=${place.lon.toFixed(4)}&name=${encodeURIComponent(place.name)}`,
          tag: alertKey,
          urgency: alert.severityRank >= 4 ? 'high' : 'normal',
          topic: 'solara-alert',
        })
        if (ok) {
          pushes++
          await markSent(dev, alertKey)
        }
      }
    }
  }

  // Prune old sent markers (30 days)
  const cutoff = new Date(Date.now() - 30 * 24 * 3600_000).toISOString()
  await db.prepare('DELETE FROM push_sent WHERE sent_at < ?').bind(cutoff).run()

  return {
    ok: true,
    devices: meta.size,
    places: placeList.length,
    alertsChecked,
    pushes,
    clearSkyPushes,
    errors,
    apnsConfigured: apnsOk,
  }
}
