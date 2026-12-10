import { Link, useNavigate } from 'react-router-dom'
import { Icon } from './icons'

export type HomeSheet = 'explore' | 'alerts'

/**
 * Bottom tab bar shared by the redesigned screens.
 * Explore / Alerts open sheets on the home screen; from other screens they
 * navigate home and ask it to open that sheet.
 */
export function TabBar({
  active,
  alertCount = 0,
  onSheet,
}: {
  active: 'today' | 'radar'
  alertCount?: number
  onSheet?: (s: HomeSheet) => void
}) {
  const nav = useNavigate()
  const open = (s: HomeSheet) => (onSheet ? onSheet(s) : nav('/', { state: { sheet: s } }))
  return (
    <nav className="sx-tabs" aria-label="Main">
      <Link to="/" className={`sx-tab ${active === 'today' ? 'is-on' : ''}`} aria-current={active === 'today' ? 'page' : undefined}>
        <Icon.today />
        Today
      </Link>
      <Link to="/radar" className={`sx-tab ${active === 'radar' ? 'is-on' : ''}`} aria-current={active === 'radar' ? 'page' : undefined}>
        <Icon.radar />
        Radar
      </Link>
      <button type="button" className="sx-tab" onClick={() => open('explore')}>
        <Icon.explore />
        Explore
      </button>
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
