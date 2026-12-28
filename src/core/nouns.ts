import type { Noun } from './types'
import { leafOf } from './tree'

/** What stands behind an @: someone, somewhere or something. Only a guess until the person says so. */
const PEOPLE = /^(mom|mum|mama|mother|dad|papa|father|brother|sister|son|daughter|wife|husband|partner|boyfriend|girlfriend|grandma|grandpa|aunt|uncle|cousin|friend|boss|doctor|dentist|therapist|coach|teacher|neighbou?r|baby|kids?)$/
const PLACES = /^(home|house|office|work|gym|school|uni|university|library|cafe|café|bar|pub|restaurant|park|beach|hospital|clinic|airport|station|hotel|church|shop|store|supermarket|garden|kitchen|bed|bedroom|couch|desk|car|train|plane|bus|disney([_-]?(land|world))?|(.+_)?(airport|station|hotel|beach|park|falls|island|city|world|land|mountains?|lake))$/

/** What a name says by itself, if it does. */
export function surely(name: string): Noun['what'] | undefined {
  const [leaf, first] = [leafOf(name), name.split('.')[0]]
  return PEOPLE.test(leaf) || PEOPLE.test(first) ? 'person' : PLACES.test(leaf) || PLACES.test(first) ? 'place' : undefined
}
export function guess(name: string, texts: string[] = []): Noun['what'] {
  const known = surely(name)
  if (known) return known
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const at = new RegExp(String.raw`\b(?:at|in|to|from|near|inside|outside)\s+(?:the\s+)?@${esc}(?![\p{L}\p{N}_])`, 'iu')
  // Travelling is to somewhere, unless it says with whom.
  const away = new RegExp(String.raw`\+(?:travel|holiday|trip|vacation)[\p{L}\p{N}_.]*(?:\((?:(?!with)[^()@])*|(?:\([^()]*\))?\s+)@${esc}(?![\p{L}\p{N}_])`, 'iu')
  return texts.some((t) => at.test(t) || away.test(t)) ? 'place' : 'person'
}
export const FACES: Record<Noun['what'], string> = { person: '👤', place: '📍', thing: '📦' }
