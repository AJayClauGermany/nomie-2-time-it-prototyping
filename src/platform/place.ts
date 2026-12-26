import { permissions } from './permissions.svelte'
import type { Place } from '../core/types'

/** Where the device is, rounded to about 100 m: enough to know "at the gym", too little to know the flat. */
export function here(exact = false): Promise<Place | null> {
  if (!navigator.geolocation || permissions.isOff('location')) return Promise.resolve(null)
  return new Promise((ok) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        const cut = (n: number) => (exact ? n : Math.round(n * 1000) / 1000)
        ok({ lat: cut(c.latitude), lng: cut(c.longitude), acc: Math.round(Math.max(c.accuracy, exact ? 0 : 100)) })
      },
      () => ok(null),
      { maximumAge: 5 * 60_000, timeout: 6000 },
    ),
  )
}

export const metres = (a: Place, b: Place) => {
  const k = Math.PI / 180
  const x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k)
  const y = (b.lat - a.lat) * k
  return Math.hypot(x, y) * 6_371_000
}
