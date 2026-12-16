/**
 * Web Push + native push registration for Solara alert notifications — no account needed.
 *
 * The device registers itself with a random install id, its push address, the places it wants
 * alerts for (rounded to ~1 km) and its quiet-hours settings. Turning alerts off removes it.
 */
import { getApiBase, isNativeApp } from '../lib/native'

function apiUrl(path: string): string {
  const p = path.startsWith('/api') ? path : `/api${path}`
  const base = getApiBase()
  return base ? `${base}${p}` : p
}

const JSON_HEADERS = { 'Content-Type': 'application/json' }
const INSTALL_ID_KEY = 'solara-install-id'
const NATIVE_TOKEN_KEY = 'solara-native-push-token'
const PREFS_KEY = 'atmos-weather-prefs-v2'

/** Random id for this install — not tied to any person */
function installId(): string {
  try {
    let id = localStorage.getItem(INSTALL_ID_KEY)
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '')
      localStorage.setItem(INSTALL_ID_KEY, id)
    }
    return id
  } catch {
    return `tmp${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`
  }
}

type PlaceLike = { name?: string; latitude?: number; longitude?: number; timezone?: string } | null | undefined

/** Home first, then the current place and a couple of saved places (max 4) */
function alertPlacesAndSettings() {
  let p: {
    homeLocation?: PlaceLike
    lastLocation?: PlaceLike
    favorites?: PlaceLike[]
    severeMode?: boolean
    quietHoursEnabled?: boolean
    quietStart?: string
    quietEnd?: string
  } = {}
  try {
    p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
  } catch {
    /* ignore */
  }
  const list = [p.homeLocation, p.lastLocation, ...(Array.isArray(p.favorites) ? p.favorites.slice(0, 3) : [])]
  const places = list
    .filter((l): l is NonNullable<PlaceLike> => Boolean(l) && Number.isFinite(l!.latitude) && Number.isFinite(l!.longitude))
    .map((l) => ({
      name: String(l.name ?? '').replace(/\s*\(Home\)\s*$/i, ''),
      latitude: Math.round(Number(l.latitude) * 100) / 100,
      longitude: Math.round(Number(l.longitude) * 100) / 100,
      timezone: l.timezone,
    }))
    .slice(0, 4)
  let tz: string | null = null
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    /* ignore */
  }
  return {
    places,
    settings: {
      severeMode: p.severeMode !== false,
      quietHoursEnabled: Boolean(p.quietHoursEnabled),
      quietStart: p.quietStart ?? '22:00',
      quietEnd: p.quietEnd ?? '07:00',
      quietTimezone: tz,
    },
  }
}

async function postDevice(addr: { kind: 'ios' | 'android'; token: string } | { kind: 'web'; web: PushSubscriptionJSON }): Promise<{ ok: boolean; reason?: string }> {
  const { places, settings } = alertPlacesAndSettings()
  if (!places.length) return { ok: false, reason: 'Pick a place first' }
  try {
    const res = await fetch(apiUrl('/api/alerts/device'), {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ id: installId(), ...addr, places, settings }),
    })
    if (!res.ok) {
      const e = (await res.json().catch(() => ({}))) as { error?: string }
      return { ok: false, reason: e.error || 'Could not register for alerts' }
    }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'Offline — alerts will register when you reconnect' }
  }
}

/**
 * Re-send this device's places and settings (after a place or quiet-hours change).
 * Only does anything once the device already has a push address.
 */
export async function syncAlertDevice(): Promise<void> {
  if (isNativeApp()) {
    let token: string | null = null
    try {
      token = localStorage.getItem(NATIVE_TOKEN_KEY)
    } catch {
      /* ignore */
    }
    if (token) await postDevice({ kind: /android/i.test(navigator.userAgent) ? 'android' : 'ios', token })
    return
  }
  try {
    if (!('serviceWorker' in navigator)) return
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) await postDevice({ kind: 'web', web: sub.toJSON() })
  } catch {
    /* ignore */
  }
}

/** Alerts turned off: remove this device from the server */
async function removeAlertDevice(): Promise<void> {
  try {
    await fetch(apiUrl('/api/alerts/device/delete'), {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ id: installId() }),
    })
  } catch {
    /* ignore */
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function fetchVapidPublicKey(): Promise<string | null> {
  const fromEnv = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (fromEnv) return fromEnv
  try {
    const res = await fetch(apiUrl('/api/push/vapid-public-key'))
    if (!res.ok) return null
    const data = (await res.json()) as { publicKey?: string }
    return data.publicKey || null
  } catch {
    return null
  }
}

/**
 * Ensure push subscription is registered with the server.
 * Always re-POSTs the current browser subscription (idempotent upsert) so
 * VAPID rotation / expired endpoints recover without toggling Notify off/on.
 */
export async function ensurePushSubscription(): Promise<{ ok: boolean; reason?: string }> {
  return subscribeWebPush({ forceServerSync: true })
}

const PUSH_STATUS_KEY = 'solara-push-status-v1'

export interface PushStatus {
  lastOkAt?: number
  lastError?: string
  lastTestAt?: number
  platform?: string
}

export function loadPushStatus(): PushStatus {
  try {
    const raw = localStorage.getItem(PUSH_STATUS_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as PushStatus
  } catch {
    return {}
  }
}

function savePushStatus(patch: PushStatus) {
  try {
    const next = { ...loadPushStatus(), ...patch }
    localStorage.setItem(PUSH_STATUS_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

/** Local test notification so users can verify permission without waiting for weather. */
export async function sendTestNotification(): Promise<{ ok: boolean; reason?: string }> {
  try {
    if (isNativeApp()) {
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications')
        const perm = await LocalNotifications.requestPermissions()
        if (perm.display !== 'granted') {
          return { ok: false, reason: 'Notification permission denied' }
        }
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 1_000_000),
              title: 'Solara test',
              body: 'Alerts will look like this when weather risks appear.',
              schedule: { at: new Date(Date.now() + 500) },
            },
          ],
        })
        savePushStatus({ lastTestAt: Date.now(), lastOkAt: Date.now(), platform: 'native' })
        return { ok: true }
      } catch {
        /* fall through to web */
      }
    }

    if (!('Notification' in window)) {
      return { ok: false, reason: 'Notifications not supported' }
    }
    if (Notification.permission !== 'granted') {
      const p = await Notification.requestPermission()
      if (p !== 'granted') return { ok: false, reason: 'Permission denied' }
    }
    // Prefer SW showNotification when available (works more like real push)
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready
      await reg.showNotification('Solara test', {
        body: 'Alerts will look like this when the app is closed.',
        icon: '/icons/icon-192.png',
        tag: 'solara-test',
        data: { url: '/' },
      })
    } else {
      new Notification('Solara test', {
        body: 'Alerts will look like this when the app is closed.',
        icon: '/icons/icon-192.png',
        tag: 'solara-test',
      })
    }
    savePushStatus({ lastTestAt: Date.now(), lastOkAt: Date.now(), platform: 'web' })
    // Also re-sync the push registration
    const sub = await ensurePushSubscription()
    if (!sub.ok && sub.reason) {
      savePushStatus({ lastError: sub.reason })
    } else {
      savePushStatus({ lastOkAt: Date.now(), lastError: undefined })
    }
    return { ok: true }
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'Test failed'
    savePushStatus({ lastError: reason })
    return { ok: false, reason }
  }
}

export function recordPushSyncResult(ok: boolean, reason?: string) {
  if (ok) savePushStatus({ lastOkAt: Date.now(), lastError: undefined })
  else if (reason) savePushStatus({ lastError: reason })
}

/** Subscribe browser/PWA to Web Push and register this device for alerts (no account). */
export async function subscribeWebPush(opts?: {
  forceServerSync?: boolean
}): Promise<{ ok: boolean; reason?: string }> {
  if (isNativeApp()) {
    return subscribeNativePush()
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'Push not supported in this browser' }
  }
  try {
    if (Notification.permission === 'denied') {
      return { ok: false, reason: 'Notifications blocked in browser settings' }
    }
    if (Notification.permission !== 'granted') {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') return { ok: false, reason: 'Permission denied' }
    }

    const publicKey = await fetchVapidPublicKey()
    if (!publicKey) return { ok: false, reason: 'Push server not configured' }

    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      })
    }

    // Always (re)register with the server — idempotent upsert by install id
    const json = sub.toJSON()
    if (!json.endpoint) {
      return { ok: false, reason: 'Invalid push subscription' }
    }
    const first = await postDevice({ kind: 'web', web: json })
    if (first.ok || !opts?.forceServerSync) return first
    // VAPID key rotation: drop the old subscription and make a new one
    try {
      await sub.unsubscribe()
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      })
      return await postDevice({ kind: 'web', web: sub.toJSON() })
    } catch {
      return first
    }
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : 'Push subscribe failed',
    }
  }
}

export async function unsubscribeWebPush(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) await sub.unsubscribe().catch(() => {})
    }
  } catch {
    /* ignore */
  }
  await removeAlertDevice()
}

async function subscribeNativePush(): Promise<{ ok: boolean; reason?: string }> {
  try {
    let remoteOk = false

    // Capacitor Push Notifications (remote) — token stored for APNs send when secrets set
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications')
      const perm = await PushNotifications.requestPermissions()
      if (perm.receive === 'granted') {
        // Avoid duplicate listeners across re-subscribe
        try {
          await PushNotifications.removeAllListeners()
        } catch {
          /* ignore */
        }
        await PushNotifications.addListener('registration', (token) => {
          if (!token?.value) return
          try {
            localStorage.setItem(NATIVE_TOKEN_KEY, token.value)
          } catch {
            /* ignore */
          }
          void postDevice({ kind: /android/i.test(navigator.userAgent) ? 'android' : 'ios', token: token.value }).then((r) =>
            recordPushSyncResult(r.ok, r.reason),
          )
        })
        await PushNotifications.addListener('registrationError', (err) => {
          console.warn('Solara APNs registration error', err)
        })
        await PushNotifications.addListener(
          'pushNotificationActionPerformed',
          (action) => {
            const data = action.notification?.data as { url?: string } | undefined
            const path = data?.url
            if (path && typeof path === 'string') {
              try {
                const u = path.startsWith('http')
                  ? new URL(path)
                  : new URL(path, window.location.origin)
                window.location.assign(u.pathname + u.search)
              } catch {
                /* ignore */
              }
            }
          },
        )
        await PushNotifications.register()
        remoteOk = true
      }
    } catch {
      /* plugin may be missing until cap sync */
    }

    // Local notifications — proximity threats + offline triggers
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      await LocalNotifications.requestPermissions()
    } catch {
      /* optional */
    }

    return {
      ok: true,
      reason: remoteOk ? undefined : 'Alerts on while Solara is open; allow notifications for alerts when it is closed',
    }
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : 'Native push failed',
    }
  }
}

/** Fire a local native notification (Capacitor) or browser Notification */
export async function showLocalAlert(title: string, body: string, id?: string) {
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const nid = Math.abs(
        Array.from(id || title + body).reduce((a, c) => a + c.charCodeAt(0), 0),
      ) % 100000
      await LocalNotifications.schedule({
        notifications: [
          {
            id: nid,
            title,
            body,
            schedule: { at: new Date(Date.now() + 500) },
            extra: { solara: true },
          },
        ],
      })
      return
    } catch {
      /* fall through */
    }
  }
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/icons/icon-192.png', tag: id })
    } catch {
      /* ignore */
    }
  }
}
