import { lazy, useCallback, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { GlobeShell } from '../redesign/GlobeShell'
import {
  type GlobeMode,
  loadGlobePrefs,
  saveGlobePrefs,
} from '../lib/globePrefs'

const GlobalRadarGlobe = lazy(() =>
  import('../components/GlobalRadarGlobe').then((m) => ({ default: m.GlobalRadarGlobe })),
)

const MODES: { id: GlobeMode; labelKey: string }[] = [
  { id: 'radar', labelKey: 'globe.modeRadar' },
  { id: 'storms', labelKey: 'globe.modeStorms' },
  { id: 'eclipse', labelKey: 'globe.modeEclipse' },
  { id: 'space', labelKey: 'globe.modeSpace' },
]

/**
 * Full-screen Mission Earth — 3D globe with radar / storms / eclipses.
 * Route: /globe · /earth
 */
export default function GlobePage() {
  const { te } = useI18n()
  const [mode, setMode] = useState<GlobeMode>(() => loadGlobePrefs().mode)

  const onMode = useCallback((m: GlobeMode) => {
    setMode(m)
    saveGlobePrefs({ mode: m })
  }, [])

  return (
    <GlobeShell
      modes={MODES.map((m) => ({ id: m.id, label: te(m.labelKey as 'globe.modeRadar') }))}
      mode={mode}
      onMode={(m) => onMode(m as GlobeMode)}
      loadingLabel={te('globe.loading')}
    >
      <ErrorBoundary compact label="Earth hit a problem">
        <GlobalRadarGlobe missionMode={mode} onMissionModeChange={onMode} />
      </ErrorBoundary>
    </GlobeShell>
  )
}
