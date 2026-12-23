/**
 * Driving route for the Travel tab.
 *
 * Uses the Apple Maps Server API when a MapKit key is configured:
 *   MAPS_KEY_ID      — key id of a key with the MapKit JS / Maps service enabled
 *   MAPS_TEAM_ID     — Apple Developer team id (falls back to APNS_TEAM_ID)
 *   MAPS_PRIVATE_KEY — that key's .p8 contents
 * Without those it falls back to the public OSRM router so the feature still works.
 *
 * Returns { provider, distanceM, durationS, coords: [[lat, lon], ...] } with coords thinned to ≤ 500 points.
 */

function pemToArrayBuffer(pem) {
  const b64 = String(pem)
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/-----BEGIN EC PRIVATE KEY-----/g, '')
    .replace(/-----END EC PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '')
  const bin = atob(b64)
  const buf = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
  return buf.buffer
}

function b64url(buf) {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const textB64url = (t) => btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function isAppleMapsConfigured(env) {
  return Boolean(env.MAPS_KEY_ID && (env.MAPS_TEAM_ID || env.APNS_TEAM_ID) && env.MAPS_PRIVATE_KEY)
}

let authCache = { token: null, exp: 0 }
let accessCache = { token: null, exp: 0 }

async function mapsAuthToken(env) {
  const now = Math.floor(Date.now() / 1000)
  if (authCache.token && authCache.exp > now + 120) return authCache.token
  const header = textB64url(JSON.stringify({ alg: 'ES256', kid: env.MAPS_KEY_ID, typ: 'JWT' }))
  const claims = textB64url(JSON.stringify({ iss: env.MAPS_TEAM_ID || env.APNS_TEAM_ID, iat: now, exp: now + 30 * 60 }))
  const unsigned = `${header}.${claims}`
  const key = await crypto.subtle.importKey('pkcs8', pemToArrayBuffer(env.MAPS_PRIVATE_KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned))
  authCache = { token: `${unsigned}.${b64url(sig)}`, exp: now + 30 * 60 }
  return authCache.token
}

async function mapsAccessToken(env) {
  const now = Math.floor(Date.now() / 1000)
  if (accessCache.token && accessCache.exp > now + 60) return accessCache.token
  const res = await fetch('https://maps-api.apple.com/v1/token', {
    headers: { Authorization: `Bearer ${await mapsAuthToken(env)}` },
  })
  if (!res.ok) throw new Error(`apple token ${res.status}`)
  const j = await res.json()
  accessCache = { token: j.accessToken, exp: now + Math.max(60, Number(j.expiresInSeconds) || 1800) }
  return accessCache.token
}

function thin(coords, max = 500) {
  if (coords.length <= max) return coords
  const step = (coords.length - 1) / (max - 1)
  const out = []
  for (let i = 0; i < max; i++) out.push(coords[Math.round(i * step)])
  return out
}

async function appleRoute(env, from, to) {
  const token = await mapsAccessToken(env)
  const q = new URLSearchParams({
    origin: `${from.lat},${from.lon}`,
    destination: `${to.lat},${to.lon}`,
    transportType: 'Automobile',
  })
  const res = await fetch(`https://maps-api.apple.com/v1/directions?${q}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`apple directions ${res.status}`)
  const j = await res.json()
  const route = j.routes?.[0]
  if (!route) throw new Error('apple: no route')
  const coords = []
  for (const si of route.stepIndexes || []) {
    const step = j.steps?.[si]
    const path = step ? j.stepPaths?.[step.stepPathIndex] : null
    for (const p of path || []) coords.push([p.latitude, p.longitude])
  }
  if (coords.length < 2) throw new Error('apple: empty path')
  return {
    provider: 'apple',
    distanceM: Number(route.distanceMeters) || 0,
    durationS: Number(route.durationSeconds) || 0,
    name: route.name || '',
    coords: thin(coords),
  }
}

async function osrmRoute(from, to) {
  const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`
  const res = await fetch(url, { headers: { 'User-Agent': 'Solara Weather (travel)' } })
  if (!res.ok) throw new Error(`osrm ${res.status}`)
  const j = await res.json()
  const r = j.routes?.[0]
  if (!r) throw new Error('osrm: no route')
  return {
    provider: 'osrm',
    distanceM: r.distance,
    durationS: r.duration,
    name: '',
    coords: thin(r.geometry.coordinates.map(([lon, lat]) => [lat, lon])),
  }
}

export async function getDrivingRoute(env, from, to) {
  if (isAppleMapsConfigured(env)) {
    try {
      return await appleRoute(env, from, to)
    } catch (e) {
      console.error('apple route failed, using fallback', e)
    }
  }
  return osrmRoute(from, to)
}
