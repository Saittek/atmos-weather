import './solara-logo.css'

/**
 * Solara brand mark: a total eclipse seen from the ground — swirling corona,
 * dark moon, diamond-ring sparkle, twilight sky and hills. Pure CSS/SVG, animated.
 * `size` is in px; motion stops for reduced-motion users.
 */
export function SolaraMark({ size = 40, scene = true, label }: { size?: number; scene?: boolean; label?: string }) {
  return (
    <span
      className={`slogo${scene ? ' slogo-scene' : ''}`}
      style={{ fontSize: `${size}px` }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {scene && (
        <svg className="slogo-land" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 84c14-6 24-6 36-2s22 5 34-1 22-6 30-3V100H0z" fill="#0B0F22" />
          <path d="M0 90c18-5 30-4 44 0s30 4 56-2V100H0z" fill="#04060E" />
        </svg>
      )}
      <span className="slogo-sun">
        <span className="slogo-halo" />
        <span className="slogo-corona" />
        <span className="slogo-moon" />
        <span className="slogo-bead" />
      </span>
    </span>
  )
}

/** Mark + wordmark lockup for headers. */
export function SolaraLogo({ size = 32 }: { size?: number }) {
  return (
    <span className="slogo-lockup">
      <SolaraMark size={size} />
      <span className="slogo-word" style={{ fontSize: `${Math.round(size * 0.62)}px` }}>
        Solara
      </span>
    </span>
  )
}
