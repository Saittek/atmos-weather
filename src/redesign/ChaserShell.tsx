import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SkyBackground } from './SkyBackground'
import { TabBar } from './TabBar'
import { Icon } from './icons'
import type { SceneKey } from './scene'
import './solara-home.css'
import './solara-radar2.css'
import './solara-stargaze.css'
import './solara-explore.css'
import './solara-chaser.css'

/** Living-sky frame for the storm chaser desk: live sky, header, section tabs, safety note, tab bar. */
export function ChaserShell({
  placeName,
  scene,
  onRefresh,
  refreshing,
  onShare,
  shareMsg,
  tab,
  tabs,
  onTab,
  children,
}: {
  placeName?: string
  scene: SceneKey
  onRefresh: () => void
  refreshing: boolean
  onShare?: () => void
  shareMsg: string | null
  tab: string
  tabs: { id: string; label: string }[]
  onTab: (id: string) => void
  children: ReactNode
}) {
  return (
    <div className="sx cx-living chaser-page" data-tab={tab}>
      <SkyBackground scene={scene} />
      <div className="ex-dim cx-dim" aria-hidden="true" />
      <header className="sgx-head">
        <Link to="/explore" className="sx-round sx-glass" aria-label="Back to Explore">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
        <div className="sgx-title">
          <h1>Storm chaser</h1>
          {placeName && (
            <p>
              <Icon.pin size={13} /> {placeName}
            </p>
          )}
        </div>
        {onShare && (
          <button type="button" className="sgx-red sx-glass" onClick={onShare} title="Share a chase pack: radar, hazards and alerts">
            {shareMsg ?? 'Share'}
          </button>
        )}
        <button type="button" className="sx-round sx-glass" onClick={onRefresh} disabled={refreshing} aria-label="Refresh">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={refreshing ? 'sgx-spin' : undefined}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
        </button>
      </header>

      <div className="sgx-tabs" role="tablist" aria-label="Storm chaser sections">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => onTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="cx-body">
        {children}
        <p className="cx-safety">
          For awareness only, not a chase briefing. Always follow official NWS / Environment Canada alerts and SPC
          outlooks. Never drive into a storm core or floodwater.
        </p>
      </div>
      <TabBar active="explore" />
    </div>
  )
}
