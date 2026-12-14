/**
 * Is this place a big city? Decides between the city skyline and the countryside horizon.
 * Saved places from search carry their population; places from GPS (or older saved places)
 * don't, so we look the name up once and remember the answer for those coordinates.
 */
import { useEffect, useState } from 'react'
import type { LocationResult } from '../../api/types'
import { searchLocations } from '../../api/weather'

/** 100,000 people or more counts as a city (Regina, Saskatoon, Calgary, Edmonton, Miami…) */
export const CITY_POPULATION = 100_000

const CACHE_KEY = 'solara-place-population'

function readCache(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

function writeCache(key: string, pop: number) {
  try {
    const c = readCache()
    c[key] = pop
    const keys = Object.keys(c)
    // keep it small
    if (keys.length > 60) delete c[keys[0]]
    localStorage.setItem(CACHE_KEY, JSON.stringify(c))
  } catch {
    /* ignore */
  }
}

const km = (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) => {
  const R = 6371
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** Population for a place, looked up by name near its coordinates when it isn't known */
export async function lookupPopulation(loc: LocationResult): Promise<number> {
  const name = loc.name.replace(/\s*\(Home\)\s*$/i, '').split(',')[0].trim()
  if (!name || /^-?\d/.test(name)) return 0
  const hits = await searchLocations(name)
  const near = hits
    .filter((h) => typeof h.population === 'number' && km(h, loc) <= 35)
    .sort((a, b) => km(a, loc) - km(b, loc))[0]
  return near?.population ?? 0
}

export function useUrban(loc: LocationResult | null | undefined): boolean {
  const known = loc?.population
  const lat = loc?.latitude
  const lon = loc?.longitude
  const key = lat != null && lon != null ? `${lat.toFixed(2)},${lon.toFixed(2)}` : ''
  const [pop, setPop] = useState<number | null>(() => (known != null ? known : key ? (readCache()[key] ?? null) : null))

  useEffect(() => {
    if (!loc || !key) return
    if (known != null) {
      setPop(known)
      return
    }
    const cached = readCache()[key]
    if (cached != null) {
      setPop(cached)
      return
    }
    setPop(null)
    let live = true
    lookupPopulation(loc)
      .then((p) => {
        writeCache(key, p)
        if (live) setPop(p)
      })
      .catch(() => {
        /* offline: keep the countryside */
      })
    return () => {
      live = false
    }
  }, [key, known, loc?.name]) // eslint-disable-line react-hooks/exhaustive-deps

  return (pop ?? 0) >= CITY_POPULATION
}
