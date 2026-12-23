import type { ReactNode } from 'react'
import { sceneFor } from './scene'

type P = { size?: number }

const svg = (size: number, children: ReactNode, stroke = 'currentColor') => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke}
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
)

const SUN = (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </>
)
const CLOUD = <path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z" />
const CLOUD_HI = <path d="M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7z" />
const MOON = <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />

/** Small line icon for a WMO code. */
export function WxIcon({ code, isDay = true, size = 22 }: { code: number; isDay?: boolean; size?: number }) {
  const s = sceneFor(code, isDay)
  switch (s) {
    case 'clear':
      return svg(size, SUN, '#FFD27A')
    case 'night':
      return svg(size, MOON, '#F3F0E4')
    case 'partly':
      return svg(
        size,
        <>
          <path d="M8 3v1.5M3.5 8H5M4.8 4.8l1 1M12.5 5.5a4 4 0 0 0-7 3.5" stroke="#FFD27A" />
          <path d="M9 20h8a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 14a3 3 0 0 0 1 6z" />
        </>,
      )
    case 'partlynight':
      return svg(
        size,
        <>
          <path d="M13 5.5A4.5 4.5 0 0 1 6.5 11a4.5 4.5 0 0 0 6.5-5.5z" stroke="#F3F0E4" />
          <path d="M9 20h8a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 14a3 3 0 0 0 1 6z" />
        </>,
      )
    case 'cloudy':
      return svg(size, CLOUD)
    case 'fog':
      return svg(size, <path d="M4 9h16M3 13h18M5 17h14" />)
    case 'snow':
    case 'heavysnow':
      return svg(
        size,
        <>
          {CLOUD_HI}
          <path d="M8 18v.01M12 19v.01M16 18v.01M10 21v.01M14 21v.01" stroke="#DCEBFF" strokeWidth={2.6} />
        </>,
      )
    case 'severe':
    case 'storm':
      return svg(
        size,
        <>
          {CLOUD_HI}
          <path d="M13 14l-2.5 4h3L11 22" stroke="#FFD27A" />
        </>,
      )
    default:
      return svg(
        size,
        <>
          {CLOUD_HI}
          <path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2" stroke="#9CC8FF" />
        </>,
      )
  }
}

export const Icon = {
  pin: ({ size = 16 }: P) =>
    svg(size, <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>),
  star: ({ size = 20, filled = false }: P & { filled?: boolean }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? '#FFD76A' : 'none'} stroke={filled ? '#FFD76A' : 'currentColor'} strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
    </svg>
  ),
  places: ({ size = 20 }: P) =>
    svg(size, <><path d="M9 20s-5-4.4-5-8.2A5 5 0 0 1 14 11.8C14 15.6 9 20 9 20z" /><circle cx="9" cy="11.6" r="1.7" /><path d="M14.5 5.2A5 5 0 0 1 20 10c0 2.4-1.9 5-3.4 6.6" /></>),
  search: ({ size = 20 }: P) => svg(size, <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>),
  sparkle: ({ size = 18 }: P) =>
    svg(size, <path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z" />, '#FFD27A'),
  warn: ({ size = 18 }: P) =>
    svg(size, <><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4M12 17.5v.01" /></>, '#FFB36B'),
  chevron: ({ size = 16 }: P) => svg(size, <path d="M9 6l6 6-6 6" />),
  close: ({ size = 18 }: P) => svg(size, <path d="M6 6l12 12M18 6L6 18" />),
  arrow: ({ size = 18 }: P) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.6 3.4a.9.9 0 0 0-1-.2L3.9 10.1a.9.9 0 0 0 .1 1.7l6.6 1.6 1.6 6.6a.9.9 0 0 0 1.7.1l6.9-15.7a.9.9 0 0 0-.2-1z" />
    </svg>
  ),
  locate: ({ size = 18 }: P) =>
    svg(size, <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7" /></>),
  today: ({ size = 22 }: P) => svg(size, SUN),
  radar: ({ size = 22 }: P) => svg(size, <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="M12 12l6-6" /></>),
  explore: ({ size = 22 }: P) =>
    svg(size, <path d="M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z" />),
  car: ({ size = 22 }: P) =>
    svg(size, <><path d="M5 16V11.5L7 6.5h10l2 5V16M3.5 16h17v2.5h-17z" /><path d="M5 11.5h14" /><circle cx="7.5" cy="14" r="0.6" /><circle cx="16.5" cy="14" r="0.6" /></>),
  bell: ({ size = 22 }: P) =>
    svg(size, <path d="M12 22a2.5 2.5 0 0 0 2.4-2H9.6A2.5 2.5 0 0 0 12 22zM18 16V11a6 6 0 0 0-12 0v5l-2 2h16z" />),
  globe: ({ size = 20 }: P) =>
    svg(size, <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>),
  bolt: ({ size = 20 }: P) => svg(size, <path d="M13 2L4 14h7l-1 8 9-12h-7z" />),
  stars: ({ size = 20 }: P) =>
    svg(size, <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />),
  layout: ({ size = 20 }: P) =>
    svg(size, <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M3 9h18M9 21V9" /></>),
}
