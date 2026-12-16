/**
 * The Today tools — Drive check, Almanac, Share sky, Personalize — in one glass action bar near
 * the top: under the temperature on phones, under the place name on wide screens.
 */
import { XIcon, type ExtraSheet } from './SmartCards'

const TOOLS: { id: ExtraSheet; icon: string; label: string }[] = [
  { id: 'trip', icon: 'route', label: 'Drive check' },
  { id: 'almanac', icon: 'book', label: 'Almanac' },
  { id: 'share', icon: 'share', label: 'Share sky' },
  { id: 'extras', icon: 'sliders', label: 'Personalize' },
]

export function ToolBar({ onOpen, className = '' }: { onOpen: (s: ExtraSheet) => void; className?: string }) {
  return (
    <nav className={`sx-qbar sx-glass ${className}`.trim()} aria-label="Tools">
      {TOOLS.map((t) => (
        <button key={t.id} type="button" className="sx-qbar-btn" onClick={() => onOpen(t.id)}>
          <XIcon name={t.icon} size={20} />
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  )
}
