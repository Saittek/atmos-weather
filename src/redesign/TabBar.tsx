import { Link, useNavigate } from 'react-router-dom'
import { Icon } from './icons'
import { SolaraLogo } from './SolaraLogo'

export type HomeSheet = 'alerts'

/**
 * Bottom tab bar shared by the redesigned screens.
 * Alerts opens a sheet on the home screen; from other screens it navigates
 * home and asks it to open that sheet.
 */
export function TabBar({
  active,
  alertCount = 0,
  onSheet,
}: {
  active: 'today' | 'radar' | 'travel' | 'explore'
  alertCount?: number
  onSheet?: (s: HomeSheet) => void
}) {
  const nav = useNavigate()
  const open = (s: HomeSheet) => (onSheet ? onSheet(s) : nav('/', { state: { sheet: s } }))
  return (
    <nav className="sx-tabs" aria-label="Main">
      <Link to="/" className="sx-brand" aria-label="Solara home">
        <SolaraLogo size={30} />
      </Link>
      <Link to="/" className={`sx-tab ${active === 'today' ? 'is-on' : ''}`} aria-current={active === 'today' ? 'page' : undefined}>
        <Icon.today />
        Today
      </Link>
      <Link to="/radar" className={`sx-tab ${active === 'radar' ? 'is-on' : ''}`} aria-current={active === 'radar' ? 'page' : undefined}>
        <Icon.radar />
        Radar
      </Link>
      <Link to="/travel" className={`sx-tab ${active === 'travel' ? 'is-on' : ''}`} aria-current={active === 'travel' ? 'page' : undefined}>
        <Icon.car />
        Travel
      </Link>
      <Link to="/explore" className={`sx-tab ${active === 'explore' ? 'is-on' : ''}`} aria-current={active === 'explore' ? 'page' : undefined}>
        <Icon.explore />
        Explore
      </Link>
      <button type="button" className="sx-tab" onClick={() => open('alerts')}>
        <span className="sx-tab-ico">
          <Icon.bell />
          {alertCount > 0 && <span className="sx-badge">{alertCount}</span>}
        </span>
        Alerts
      </button>
    </nav>
  )
}
