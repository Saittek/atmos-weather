/**
 * A small church with a cross on its steeple that sits on the horizon all year: a country church
 * on the Prairies, an old downtown church among the towers, a chapel by the trees elsewhere
 * (viewBox units, ground at y=58). After dark its cross glows softly; at Christmas the windows
 * glow warm gold (stained glass, a wreath and roof lights on Christmas Eve and Day), and over
 * Easter weekend the cross shines white with soft rays.
 */
import { Bulbs, sag } from './HolidayDecor'

const G = 58

export type ChurchLight = 'none' | 'christmas' | 'christmasBig' | 'easter'

export function Church({ x, dark, light }: { x: number; dark: boolean; light: ChurchLight }) {
  const xmas = light === 'christmas' || light === 'christmasBig'
  const big = light === 'christmasBig'
  const easter = light === 'easter'
  // Window light: none by day unless it's a holiday; warm or stained glass after dark
  const glass = xmas ? (dark ? 1 : 0.55) : easter ? (dark ? 0.85 : 0) : 0
  const warm = '#ffcf6e'
  const stained = big ? ['#ff6b6b', '#6fa8ff', '#ffd36b'] : [warm, warm, warm]
  const crossLit = dark || xmas || easter
  const crossCol = !crossLit ? 'currentColor' : xmas ? '#ffd36b' : easter ? '#fffaf0' : '#f4efe0'
  const cx = x + 2.5
  const cy = G - 32.3
  return (
    <g className="sx-church">
      {/* Easter: soft rays of light behind the cross */}
      {easter && (
        <g className="sx-church-rays" stroke="rgba(255, 248, 225, 0.5)" strokeWidth="0.35" strokeLinecap="round">
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2
            const r1 = 3.2
            const r2 = i % 2 ? 7 : 9.5
            return <line key={i} x1={cx + Math.cos(a) * r1} y1={cy + Math.sin(a) * r1} x2={cx + Math.cos(a) * r2} y2={cy + Math.sin(a) * r2} />
          })}
        </g>
      )}
      {/* tower, spire and the nave with its front gable */}
      <path
        d={`M${x} ${G} V${G - 20} H${x - 0.5} L${x + 2.5} ${G - 29} L${x + 5.5} ${G - 20} H${x + 5} V${G - 9} L${x + 11.5} ${G - 14.5} L${x + 18} ${G - 9} V${G} Z`}
      />
      {/* the cross */}
      <path
        className={crossLit ? `sx-church-cross is-lit${xmas ? ' is-gold' : easter ? ' is-white' : ''}` : 'sx-church-cross'}
        d={`M${cx} ${G - 28.6} V${G - 34} M${cx - 1.4} ${cy} H${cx + 1.4}`}
        stroke={crossCol}
        strokeWidth="0.8"
        strokeLinecap="round"
        fill="none"
      />
      {glass > 0 && (
        <g opacity={glass} className={dark ? 'sx-church-glass is-dark' : 'sx-church-glass'}>
          {/* arched windows on the front, a round window under the gable, one in the tower */}
          {[x + 7.6, x + 15.4].map((wx, i) => (
            <path key={wx} d={`M${wx - 0.8} ${G - 2.6} V${G - 6} a.8 .8 0 0 1 1.6 0 V${G - 2.6} Z`} fill={stained[i]} />
          ))}
          <circle cx={x + 11.5} cy={G - 10.6} r="1.05" fill={stained[2]} />
          {!big && <path d={`M${x + 1.8} ${G - 13} V${G - 15.4} a.7 .7 0 0 1 1.4 0 V${G - 13} Z`} fill={warm} />}
          {/* the open door glows too */}
          <path d={`M${x + 10.6} ${G} V${G - 3.2} a.9 .9 0 0 1 1.8 0 V${G} Z`} fill={warm} opacity={0.8} />
        </g>
      )}
      {big && (
        <>
          {/* a wreath on the tower and lights along the roof */}
          <circle cx={x + 2.5} cy={G - 14.4} r="1.15" fill="none" stroke="#2f8a4a" strokeWidth="0.7" />
          <circle cx={x + 2.5} cy={G - 13.3} r="0.35" fill="#e0303a" />
          <Bulbs pts={[...sag(x + 5, G - 9, x + 11.5, G - 14.5, 0, 2.8), [x + 11.5, G - 15.1], ...sag(x + 11.5, G - 14.5, x + 18, G - 9, 0, 2.8)]} dark={dark} seed={2} />
        </>
      )}
    </g>
  )
}
