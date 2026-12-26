import type { Noun } from './types'
import { leafOf } from './tree'

/** What stands behind an @: someone, somewhere or something. Only a guess until the person says so. */
const PEOPLE = /^(mom|mum|mama|mother|dad|papa|father|brother|sister|son|daughter|wife|husband|partner|boyfriend|girlfriend|grandma|grandpa|aunt|uncle|cousin|friend|boss|doctor|dentist|therapist|coach|teacher|neighbou?r|baby|kids?)$/
const PLACES = /^(home|house|office|work|gym|school|uni|university|library|cafe|café|bar|pub|restaurant|park|beach|hospital|clinic|airport|station|hotel|church|shop|store|supermarket|garden|kitchen|bed|bedroom|couch|desk|car|train|plane|bus|disney(land|world))$/

export function guess(name: string, texts: string[] = []): Noun['what'] {
  const leaf = leafOf(name)
  const first = name.split('.')[0]
  if (PEOPLE.test(leaf) || PEOPLE.test(first)) return 'person'
  if (PLACES.test(leaf) || PLACES.test(first)) return 'place'
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const at = new RegExp(String.raw`\b(?:at|in|to|from|near|inside|outside)\s+(?:the\s+)?@${esc}(?![\p{L}\p{N}_])`, 'iu')
  return texts.some((t) => at.test(t)) ? 'place' : 'person'
}
export const FACES: Record<Noun['what'], string> = { person: '👤', place: '📍', thing: '📦' }
