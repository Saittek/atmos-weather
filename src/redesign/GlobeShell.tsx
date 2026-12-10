import { Suspense, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { TabBar } from './TabBar'
import './solara-home.css'
import './solara-globe.css'

/** Living-style frame for the 3D globe: edge-to-edge planet, glass mode switcher, tab bar. */
export function GlobeShell({
  modes,
  mode,
  onMode,
  loadingLabel,
  children,
}: {
  modes: { id: string; label: string }[]
  mode: string
  onMode: (id: string) => void
  loadingLabel: string
  children: ReactNode
}) {
  return (
    <div className="sx gx-living">
      <h1 className="sx-sr">Global view</h1>
      <div className="gx-stage">
        <Suspense
          fallback={
            <div className="rx-loading" role="status">
              {loadingLabel}
            </div>
          }
        >
          {children}
        </Suspense>
      </div>
      <header className="gx-top">
        <Link to="/explore" className="sx-round gx-glass" aria-label="Back to Explore">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
        <div className="gx-modes gx-glass" role="tablist" aria-label="What to show on the globe">
          {modes.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => onMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      </header>
      <TabBar active="explore" />
    </div>
  )
}
