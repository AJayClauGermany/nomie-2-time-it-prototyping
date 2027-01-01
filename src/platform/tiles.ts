import { allow, disallow, isAllowed } from './hosts'

/**
 * Pictures of streets, from OpenStreetMap. Whoever draws them learns which part of the world someone looks at, so they
 * are only asked for after someone said so. Without them, a map shows the land and the places one has given a name.
 */
const HOST = 'https://tile.openstreetmap.org'
export const streets = { on: () => isAllowed(HOST), allow: () => allow(HOST), stop: () => disallow(HOST), host: new URL(HOST).host }

const have = new Map<string, Promise<string>>()
/** As an address of a picture that is here already, since the page may not load pictures from elsewhere by itself. */
export function tile(z: number, x: number, y: number): Promise<string> {
  const key = `${z}/${x}/${y}`
  let p = have.get(key)
  if (!p) {
    p = fetch(`${HOST}/${key}.png`, { referrerPolicy: 'origin' }).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status))
      return URL.createObjectURL(await r.blob())
    })
    have.set(key, p)
    p.catch(() => have.delete(key))
    // Enough for a walk around a city.
    if (have.size > 300) {
      const [old, url] = have.entries().next().value!
      have.delete(old)
      void url.then(URL.revokeObjectURL, () => {})
    }
  }
  return p
}
