/**
 * MapLibre 6 finds its web worker by looking for `maplibre-gl-worker.mjs` next to
 * its own module file. After Vite bundles everything into /assets/*, that file
 * doesn't exist, the server answers with the HTML page instead, the worker never
 * starts and every map stays blank. Bundle the worker ourselves and point
 * MapLibre at it before any map is created.
 */
import { setWorkerUrl } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

let done = false
export function ensureMaplibreWorker(): void {
  if (done) return
  done = true
  setWorkerUrl(maplibreWorkerUrl)
}

ensureMaplibreWorker()
