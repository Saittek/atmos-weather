import { useState } from 'react'
import { sendTestNotification } from '../api/push'
import { useAuth } from '../hooks/useAuth'
import type { useWeather } from '../hooks/useWeather'
import { useI18n } from '../i18n/I18nProvider'
import { AuthModal } from '../components/AuthModal'

type W = ReturnType<typeof useWeather>

/** Settings on the Explore tab: units, language, severe-weather alerts and account / sync */
export function SettingsCard({ w }: { w: W }) {
  const { locale, setLocale } = useI18n()
  const { user, logout, loading, deleteAccount } = useAuth()
  const [deleting, setDeleting] = useState(false)
  const [delPassword, setDelPassword] = useState('')
  const [delError, setDelError] = useState<string | null>(null)
  const [delBusy, setDelBusy] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const units = w.units

  const flash = (msg: string) => {
    setNote(msg)
    window.setTimeout(() => setNote(null), 3500)
  }

  return (
    <section className="sx-card sx-glass ex-settings" aria-label="Settings">
      <p className="sx-label">Units</p>
      <div className="sx-seg" role="group" aria-label="Units">
        <button type="button" aria-pressed={units === 'metric'} onClick={() => w.setUnits('metric')}>
          °C · km/h
        </button>
        <button type="button" aria-pressed={units === 'imperial'} onClick={() => w.setUnits('imperial')}>
          °F · mph
        </button>
      </div>

      <p className="sx-label">Language</p>
      <div className="sx-seg" role="group" aria-label="Language">
        <button type="button" aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>
          English
        </button>
        <button type="button" aria-pressed={locale === 'fr'} onClick={() => setLocale('fr')}>
          Français
        </button>
      </div>

      <p className="sx-label">Severe weather alerts</p>
      <label className="sx-switch-row">
        <span>
          Alert me
          <small>
            Warnings and nearby storms for {w.homeLocation ? `${w.homeLocation.name.replace(/\s*\(Home\)$/, '')} (home)` : 'your home place'} and the place you’re viewing
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={w.notifyAlerts}
          onChange={async (e) => {
            setBusy(true)
            try {
              await w.setNotifyAlerts(e.target.checked)
            } finally {
              setBusy(false)
            }
          }}
          disabled={busy}
        />
        <span className="sx-switch" aria-hidden="true" />
      </label>
      {w.notifyAlerts && (
        <>
          <label className="sx-switch-row">
            <span>
              Quiet overnight
              <small>
                No sounds {w.quietStart}–{w.quietEnd}, except the most serious warnings
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={w.quietHoursEnabled}
              onChange={(e) => w.setQuietHours({ quietHoursEnabled: e.target.checked })}
            />
            <span className="sx-switch" aria-hidden="true" />
          </label>
          <button
            type="button"
            className="sx-row"
            onClick={async () => {
              const r = await sendTestNotification()
              flash(r.ok ? 'Test notification sent' : r.reason || 'Test notification failed')
            }}
          >
            <span className="sx-row-main">Send a test notification</span>
          </button>
        </>
      )}
      {!w.homeLocation && (
        <p className="sx-muted">Tip: set your home in Saved places on the Today tab so alerts know where home is.</p>
      )}

      <p className="sx-label">Account</p>
      {loading && !user ? (
        <p className="sx-muted">Checking your account…</p>
      ) : user ? (
        <>
          <div className="sx-row is-static">
            <span className="sx-row-main">
              Signed in as <strong>{user.name || user.email}</strong>
              <small className="sx-row-sub">
                {w.cloudSynced ? 'Saved places and settings are synced' : 'Not synced yet'}
              </small>
            </span>
          </div>
          <button type="button" className="sx-row" onClick={() => void w.syncNow().then(() => flash('Synced'))}>
            <span className="sx-row-main">Sync now</span>
          </button>
          <button type="button" className="sx-row" onClick={() => void logout()}>
            <span className="sx-row-main">Sign out</span>
          </button>
          {!deleting ? (
            <button
              type="button"
              className="sx-row is-danger"
              onClick={() => {
                setDeleting(true)
                setDelError(null)
                setDelPassword('')
              }}
            >
              <span className="sx-row-main">Delete account</span>
            </button>
          ) : (
            <form
              className="sx-delete"
              onSubmit={async (e) => {
                e.preventDefault()
                setDelBusy(true)
                setDelError(null)
                try {
                  await deleteAccount(delPassword)
                  setDeleting(false)
                  setDelPassword('')
                  flash('Your account was deleted. Saved places on this device were kept.')
                } catch (err) {
                  setDelError(err instanceof Error ? err.message : 'Could not delete the account')
                } finally {
                  setDelBusy(false)
                }
              }}
            >
              <strong>Delete your Solara account?</strong>
              <p>
                This permanently deletes your account and everything stored with it: your synced saved places and
                settings and your alert registrations. It can’t be undone. Saved places on this device stay, and you
                can keep using Solara without an account.
              </p>
              <label>
                <span>Enter your password to confirm</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={delPassword}
                  onChange={(e) => setDelPassword(e.target.value)}
                  required
                />
              </label>
              {delError && (
                <p className="sx-delete-err" role="alert">
                  {delError}
                </p>
              )}
              <div className="sx-delete-actions">
                <button type="button" onClick={() => setDeleting(false)} disabled={delBusy}>
                  Cancel
                </button>
                <button type="submit" className="is-danger" disabled={delBusy || !delPassword}>
                  {delBusy ? 'Deleting…' : 'Delete account'}
                </button>
              </div>
            </form>
          )}
        </>
      ) : (
        <button type="button" className="sx-row" onClick={() => setAuthOpen(true)}>
          <span className="sx-row-main">
            Sign in or create an account
            <small className="sx-row-sub">Keep your saved places and settings on every device</small>
          </span>
        </button>
      )}
      {note && (
        <p className="sx-muted" role="status">
          {note}
        </p>
      )}
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} onSuccess={() => void w.syncNow()} />
    </section>
  )
}
