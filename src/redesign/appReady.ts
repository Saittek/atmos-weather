/**
 * Tiny "first screen is ready" signal so the launch animation can wait for the
 * weather instead of revealing an empty, still-loading screen.
 */
let ready = false
const listeners = new Set<() => void>()

export function markAppReady(): void {
  if (ready) return
  ready = true
  listeners.forEach((fn) => fn())
  listeners.clear()
}

export function isAppReady(): boolean {
  return ready
}

export function onAppReady(fn: () => void): () => void {
  if (ready) {
    fn()
    return () => {}
  }
  listeners.add(fn)
  return () => listeners.delete(fn)
}
