/**
 * Anonymous alert devices — severe-weather notifications without an account.
 *
 * A phone or browser registers with a random install id it made itself, its push address
 * (APNs token or Web Push subscription), up to four places rounded to ~1 km, and its alert
 * settings. Nothing identifies the person. Turning alerts off deletes the row; rows that
 * haven't checked in for 90 days are pruned by the cron.
 */

const ID_RE = /^[A-Za-z0-9_-]{16,64}$/
const HM_RE = /^\d{1,2}:\d{2}$/

let ensured = false

/** Create the table on first use, so no manual migration is needed on the live database */
export async function ensureAlertDevices(db) {
  if (ensured) return
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS alert_devices (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL,
        token TEXT,
        endpoint TEXT,
        p256dh TEXT,
        auth TEXT,
        places TEXT NOT NULL,
        settings TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    )
    .run()
  ensured = true
}

const round2 = (n) => Math.round(Number(n) * 100) / 100

function cleanPlaces(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  for (const p of raw) {
    const lat = Number(p?.latitude ?? p?.lat)
    const lon = Number(p?.longitude ?? p?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
    const key = `${round2(lat)},${round2(lon)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      name: String(p?.name || '').slice(0, 60) || key,
      latitude: round2(lat),
      longitude: round2(lon),
      timezone: typeof p?.timezone === 'string' ? p.timezone.slice(0, 64) : undefined,
    })
    if (out.length >= 4) break
  }
  return out
}

function cleanSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  return {
    severeMode: s.severeMode !== false,
    quietHoursEnabled: Boolean(s.quietHoursEnabled),
    quietStart: typeof s.quietStart === 'string' && HM_RE.test(s.quietStart) ? s.quietStart : '22:00',
    quietEnd: typeof s.quietEnd === 'string' && HM_RE.test(s.quietEnd) ? s.quietEnd : '07:00',
    quietTimezone: typeof s.quietTimezone === 'string' ? s.quietTimezone.slice(0, 64) : null,
  }
}

/** POST /api/alerts/device — register or update this device (no account) */
export async function registerAlertDevice(request, env, json, err) {
  const body = await request.json().catch(() => ({}))
  const id = typeof body?.id === 'string' ? body.id : ''
  if (!ID_RE.test(id)) return err('Invalid device id')
  const kind = body?.kind
  if (!['ios', 'android', 'web'].includes(kind)) return err('Invalid device kind')

  let token = null
  let endpoint = null
  let p256dh = null
  let authKey = null
  if (kind === 'web') {
    endpoint = typeof body?.web?.endpoint === 'string' ? body.web.endpoint : ''
    p256dh = typeof body?.web?.keys?.p256dh === 'string' ? body.web.keys.p256dh : ''
    authKey = typeof body?.web?.keys?.auth === 'string' ? body.web.keys.auth : ''
    if (!endpoint.startsWith('https://') || endpoint.length > 1000 || !p256dh || !authKey || p256dh.length > 200 || authKey.length > 200) {
      return err('Invalid push subscription')
    }
  } else {
    token = typeof body?.token === 'string' ? body.token.trim() : ''
    if (!/^[A-Za-z0-9:_-]{20,512}$/.test(token)) return err('Invalid device token')
  }

  const places = cleanPlaces(body?.places)
  if (!places.length) return err('Add a place to get alerts for')
  const settings = cleanSettings(body?.settings)

  await ensureAlertDevices(env.DB)
  const now = new Date().toISOString()
  // A reinstall gets a new id but keeps its push address: drop the old row
  if (token) await env.DB.prepare('DELETE FROM alert_devices WHERE token = ? AND id != ?').bind(token, id).run()
  if (endpoint) await env.DB.prepare('DELETE FROM alert_devices WHERE endpoint = ? AND id != ?').bind(endpoint, id).run()
  await env.DB.prepare(
    `INSERT INTO alert_devices (id, kind, token, endpoint, p256dh, auth, places, settings, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, token = excluded.token, endpoint = excluded.endpoint,
       p256dh = excluded.p256dh, auth = excluded.auth, places = excluded.places, settings = excluded.settings,
       updated_at = excluded.updated_at`,
  )
    .bind(id, kind, token, endpoint, p256dh, authKey, JSON.stringify(places), JSON.stringify(settings), now, now)
    .run()
  return json({ ok: true, places: places.length })
}

/** POST /api/alerts/device/delete — alerts turned off on this device */
export async function deleteAlertDevice(request, env, json, err) {
  const body = await request.json().catch(() => ({}))
  const id = typeof body?.id === 'string' ? body.id : ''
  if (!ID_RE.test(id)) return err('Invalid device id')
  await ensureAlertDevices(env.DB)
  await env.DB.prepare('DELETE FROM alert_devices WHERE id = ?').bind(id).run()
  await env.DB.prepare('DELETE FROM push_sent WHERE user_id = ?').bind(`dev:${id}`).run().catch(() => {})
  return json({ ok: true })
}
