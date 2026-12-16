import { useState } from 'react'
import { sendTestNotification } from '../api/push'
import { isAnalyticsOptedOut, setAnalyticsOptOut } from '../lib/analytics'
import type { useWeather } from '../hooks/useWeather'
import { useI18n } from '../i18n/I18nProvider'

type W = ReturnType<typeof useWeather>

/** Settings on the Explore tab: units, language and severe-weather alerts (no account needed) */
export function SettingsCard({ w }: { w: W }) {
  const { locale, setLocale } = useI18n()
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [usageOn, setUsageOn] = useState(() => !isAnalyticsOptedOut())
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

      <p className="sx-label">Privacy</p>
      <label className="sx-switch-row">
        <span>
          Anonymous usage counts
          <small>Counts which screens get opened — no name, location or anything about you</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={usageOn}
          onChange={(e) => {
            setUsageOn(e.target.checked)
            setAnalyticsOptOut(!e.target.checked)
          }}
        />
        <span className="sx-switch" aria-hidden="true" />
      </label>

      {note && (
        <p className="sx-muted" role="status">
          {note}
        </p>
      )}
    </section>
  )
}
