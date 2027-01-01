import type { Place } from './types'

/** A flat picture of the world, as every map on the web has it, from 0 to 1 in both directions. */
export type Point = { x: number; y: number }
export const flatten = (p: Pick<Place, 'lat' | 'lng'>): Point => {
  const s = Math.sin((Math.max(-85, Math.min(85, p.lat)) * Math.PI) / 180)
  return { x: p.lng / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) }
}
export const unflatten = ({ x, y }: Point): { lat: number; lng: number } => ({
  lng: (((x % 1) + 1) % 1) * 360 - 180,
  lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
})

/** Where to look from, and how close. A `zoom` of 0 shows the world 256 pixels wide, and each more doubles it. */
export interface View extends Point {
  zoom: number
}
/** The view that has all of them in it, with some room. Not closer than about 100 m, which is all a place says. */
export function viewOf(points: Point[], w: number, h: number): View {
  if (!points.length) return { x: 0.53, y: 0.36, zoom: 1 }
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const [a, b, c, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const fit = Math.log2(Math.min((w - 60) / 256 / Math.max(b - a, 1e-9), (h - 60) / 256 / Math.max(d - c, 1e-9)))
  return { x: (a + b) / 2, y: (c + d) / 2, zoom: Math.max(0, Math.min(15, fit)) }
}

/** What lies on top of each other at this size is one dot, as large as what is in it. */
export function cluster<T extends Point>(points: T[], view: View, near = 26): { x: number; y: number; of: T[] }[] {
  const size = 256 * 2 ** view.zoom
  const out: { x: number; y: number; of: T[] }[] = []
  for (const p of points) {
    const c = out.find((c) => Math.hypot(c.x - p.x, c.y - p.y) * size < near)
    if (!c) out.push({ x: p.x, y: p.y, of: [p] })
    else {
      c.of.push(p)
      c.x += (p.x - c.x) / c.of.length
      c.y += (p.y - c.y) / c.of.length
    }
  }
  return out
}

/** The outline of the land, from steps in tenths of a degree, as one path for the flat world times 1000. */
export function outline(rings: number[][]): string {
  return rings.map((r) => {
    let [x, y] = [0, 0]
    let d = ''
    for (let i = 0; i < r.length; i += 2) {
      y += r[i + 1]
      // Russia goes on past the edge, and is drawn in one piece. At the South Pole, the edge itself is the coast.
      x += Math.abs(r[i]) > 1800 && i && y > -800 ? r[i] - Math.sign(r[i]) * 3600 : r[i]
      const p = flatten({ lat: y / 10, lng: x / 10 })
      d += `${i ? 'L' : 'M'}${(p.x * 1000).toFixed(2)} ${(p.y * 1000).toFixed(2)}`
    }
    return `${d}Z`
  }).join('')
}

/** "48.137, 11.575", as it can be copied from any map. */
export function readPlace(text: string): Pick<Place, 'lat' | 'lng'> | undefined {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text)
  if (!m) return
  const [lat, lng] = [Number(m[1]), Number(m[2])]
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined
}
/** A length that is round, for the scale of a map, and how wide it is. */
export function scaleBar(view: View, lat: number, most = 90): { metres: number; px: number } {
  const perPx = (40_075_017 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** view.zoom)
  const mag = 10 ** Math.floor(Math.log10(perPx * most))
  const metres = [5, 2, 1].map((k) => k * mag).find((m) => m <= perPx * most)!
  return { metres, px: metres / perPx }
}
