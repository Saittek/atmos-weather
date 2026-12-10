import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SkyBackground } from './SkyBackground'
import { TabBar } from './TabBar'
import { Icon } from './icons'
import './solara-home.css'
import './solara-stargaze.css'

/** Living-sky frame for the stargazing page: night sky, header, section tabs, tab bar. */
export function StargazeShell({
  placeName,
  redMode,
  onToggleRed,
  onRefresh,
  refreshing,
  tab,
  tabs,
  onTab,
  children,
}: {
  placeName?: string
  redMode: boolean
  onToggleRed: () => void
  onRefresh: () => void
  refreshing: boolean
  tab: string
  tabs: { id: string; label: string }[]
  onTab: (id: string) => void
  children: ReactNode
}) {
  return (
    <div className={`sx sg-living sg-page${redMode ? ' sg-red' : ''}`} data-tab={tab}>
      {!redMode && <SkyBackground scene="night" />}
      <header className="sgx-head">
        <Link to="/explore" className="sx-round sx-glass" aria-label="Back to Explore">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
        <div className="sgx-title">
          <h1>Stargazing</h1>
          {placeName && (
            <p>
              <Icon.pin size={13} /> {placeName}
            </p>
          )}
        </div>
        <button
          type="button"
          className={`sgx-red sx-glass${redMode ? ' is-on' : ''}`}
          onClick={onToggleRed}
          aria-pressed={redMode}
          title="Red light keeps your eyes adjusted to the dark"
        >
          Red light
        </button>
        <button type="button" className="sx-round sx-glass" onClick={onRefresh} disabled={refreshing} aria-label="Refresh">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={refreshing ? 'sgx-spin' : undefined}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
        </button>
      </header>

      <div className="sgx-tabs" role="tablist" aria-label="Stargazing sections">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => onTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {children}
      <TabBar active="explore" />
    </div>
  )
}
