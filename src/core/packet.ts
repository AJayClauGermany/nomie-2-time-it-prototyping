import { toTag } from './text'
import type { Tracker } from './types'
import { dimensionOf, isMeasure, unitOf, waysOf, type Same } from './units'

/**
 * Reads what stands on a packet, however it got here: typed as `1 serving = 3 cookies = 34 g = 160 kcal, fat 7 g`, or
 * as the text of a whole label, copied out of a photo. Any other reader, such as one for pictures, only has to come up
 * with the text.
 */
type Def = Omit<Tracker, 'id'>
const def = (tag: string, label: string, emoji: string, colour: Tracker['colour'], unit: string, max: number): Def => ({ tag, label, emoji, colour, type: 'value', unit, min: 0, max, step: 1, input: 'keypad' })

/** With the most particular first, since "saturated fat" is also fat. */
const NUTRIENTS: { is: Def; words: string }[] = [
  { is: def('calories', 'Calories', '🔥', 'red', 'kcal', 3000), words: 'calories|energy|energie|kcal' },
  { is: def('fat.saturated', 'Saturated fat', '🧈', 'yellow', 'g', 100), words: '(?:of which )?saturate[sd](?: fat(?:ty acids)?)?|sat\\.? fat' },
  { is: def('fat.trans', 'Trans fat', '🧈', 'yellow', 'g', 20), words: 'trans[ -]fat' },
  { is: def('fat', 'Fat', '🧈', 'yellow', 'g', 300), words: '(?:total )?fat' },
  { is: def('cholesterol', 'Cholesterol', '🥚', 'orange', 'mg', 1000), words: 'cholesterol' },
  { is: def('sodium', 'Sodium', '🧂', 'blue', 'mg', 5000), words: 'sodium' },
  { is: def('salt', 'Salt', '🧂', 'blue', 'g', 20), words: 'salt' },
  { is: def('carbs.fiber', 'Fiber', '🌾', 'green', 'g', 100), words: '(?:dietary )?fib(?:er|re)' },
  { is: def('carbs.sugar.added', 'Added sugar', '🍬', 'magenta', 'g', 200), words: 'added sugars?' },
  { is: def('carbs.sugar', 'Sugar', '🍬', 'magenta', 'g', 300), words: '(?:total |of which )?sugars?' },
  { is: def('carbs', 'Carbs', '🍞', 'orange', 'g', 500), words: '(?:total )?carb(?:ohydrate|o)?s?\\.?' },
  { is: def('protein', 'Protein', '🥚', 'aqua', 'g', 300), words: 'proteins?' },
  { is: def('caffeine', 'Caffeine', '⚡', 'violet', 'mg', 600), words: 'caffeine' },
  { is: def('potassium', 'Potassium', '🍌', 'yellow', 'mg', 5000), words: 'potassium' },
  { is: def('calcium', 'Calcium', '🦴', 'aqua', 'mg', 3000), words: 'calcium' },
  { is: def('iron', 'Iron', '🔩', 'red', 'mg', 50), words: 'iron' },
  { is: def('vitamin_d', 'Vitamin D', '☀️', 'yellow', 'µg', 200), words: 'vitamin d' },
]
/** What a tracker for it looks like, if there is none yet. */
export const nutrient = (tag: string): Def | undefined => NUTRIENTS.find((n) => n.is.tag === tag)?.is

const HALVES: Record<string, string> = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8' }
const N = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)*)`
const UNIT = String.raw`(?:fl\.?\s?oz|[\p{L}µ]+)`
const BASIS = new RegExp(String.raw`\b(?:per|pro)\s+(?:serving|portion|(${N}\s*${UNIT}))\b`, 'giu')
const ALONE = new RegExp(String.raw`^${N}\s*${UNIT}$`, 'iu')
/** `2/3`, `1 1/2`, `1,200`, `0,5`. */
function numberOf(text: string): number {
  const whole = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(text)
  if (whole) return Number(whole[1] ?? 0) + Number(whole[2]) / Number(whole[3])
  return Number(/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text.replace(',', '.'))
}

/** How much of the thing itself: "2/3 cup (55g)", "1 oz. (28g/About 15 chips)", "3 chocolate cookies". */
function sizesIn(text: string): Same[] {
  const out: Same[] = []
  for (const m of text.matchAll(new RegExp(String.raw`(${N})\s*(fl\.?\s?oz|[\p{L}µ]+)((?:\s+\p{L}+)*)`, 'giu'))) {
    const n = numberOf(m[1])
    // In "2 slices of bread" and "1 medium banana", it is the slices and the banana that are counted.
    const first = unitOf(m[2].replace('.', ''))
    const unit = dimensionOf(first) || /^(?:serving|portion|piece|slice|bar|can|bottle|scoop|packet|pouch|container)$/.test(first) || !m[3] ? m[2].replace('.', '') : m[3].trim().split(/\s+/).at(-1)!
    if (n > 0) out.push({ n, unit: unit.toLowerCase() })
  }
  return out
}

/** Each unit once. Of an ounce and 28 g, the grams are what was weighed, and the ounce was rounded. */
function once(list: Same[]): Same[] {
  const metric = (s: Same) => /^(?:g|ml)$/.test(unitOf(s.unit!))
  const kind = (s: Same) => (isMeasure(s.unit!) ? dimensionOf(s.unit!)! : unitOf(s.unit!))
  return list.filter((s, i) => {
    const alike = list.filter((x) => kind(x) === kind(s))
    return list.indexOf(alike.find(metric) ?? alike[0]) === i
  })
}

/**
 * All the ways to say the same amount, those of the thing itself first. Empty if there was nothing in it. `mine` are the
 * trackers there are, so that what someone calls Energy goes there.
 */
export function readPacket(text: string, mine: Pick<Tracker, 'tag' | 'label'>[] = [], name = ''): Same[] {
  const own = (words: string) => mine.find((t) => t.label.toLowerCase() === words || t.tag === words)?.tag
  const sizes: Same[] = []
  let per: Same[] = []
  const found = new Map<string, Same>()
  const put = (tag: string, n: number, unit: string) => {
    // On a European label, the second column is for another amount.
    if (!found.has(tag) && Number.isFinite(n) && (n > 0 || dimensionOf(unit) === 'energy')) found.set(tag, { n, unit, tag })
  }
  const lines = text.replace(/\s?[½⅓⅔¼¾⅛]/g, (c) => ` ${HALVES[c.trim()]}`).replace(/[®™*†]/g, '').replace(/calories from fat\s*\d*/gi, '').split(/[\n;|]|,(?!\d)/)
  for (const [i, line] of lines.map((x) => x.trim()).entries()) {
    if (/servings? per|per (?:container|package|pack)|daily value|\d\s*servings$/i.test(line) && !line.includes('=')) continue
    const size = /^(?:serving|portion)(?: size)?\b[\s:]*(.*\d.*)$/i.exec(line)
    if (size) {
      sizes.push({ n: 1, unit: 'serving' }, ...sizesIn(size[1]))
      continue
    }
    const basis = [...line.matchAll(BASIS)]
    if (basis.length && !per.length) per = basis[0][1] ? sizesIn(basis[0][1]) : [{ n: 1, unit: 'serving' }]
    const pieces = line.replace(BASIS, ' ').split('=').map((x) => x.trim())
    for (const piece of pieces) {
      let rest = piece.replace(/^includes\s+/i, '')
      const before = found.size
      const energy = new RegExp(String.raw`(${N})\s*(?:kcal|calories|cal)\b`, 'i').exec(rest) ?? new RegExp(String.raw`(${N})\s*(kj)\b`, 'i').exec(rest)
      if (energy) {
        put(own('energy') ?? own('calories') ?? 'calories', numberOf(energy[1]), energy[2] ? 'kJ' : 'kcal')
        continue
      }
      const amount = String.raw`(?:less than |<\s*)?(${N})\s*(${UNIT})?(?!\s*%|[\p{L}\d.,])`
      for (const { is, words } of NUTRIENTS) {
        const w = String.raw`(?<!\p{L})(?:${words})(?!\p{L})`
        const m = new RegExp(/^[\d<]/.test(rest) ? String.raw`${amount}\s+(?:of )?${w}` : String.raw`${w}[\s:.]{0,12}${amount}`, 'iu').exec(rest)
        if (!m) continue
        const unit = m[2] ?? is.unit!
        if (!dimensionOf(unit) || dimensionOf(unit) !== dimensionOf(is.unit!)) continue
        put(own(is.label.toLowerCase()) ?? is.tag, numberOf(m[1]), unit)
        rest = rest.replace(m[0], ' ')
      }
      if (found.size > before) continue
      // "Magnesium 50 mg" is in no list, but clear enough.
      const other = new RegExp(String.raw`^(\p{L}[\p{L}\d .]*?)[\s:]+(${N})\s*(${UNIT})(?:\s+\d+\s*%)?$`, 'iu').exec(rest)
      const words = other?.[1].toLowerCase()
      if (other && words && isMeasure(other[3]) && !/\b(?:net|wt|weight|contains?|size)\b/.test(words)) put(own(words) ?? toTag(words), numberOf(other[2]), other[3])
      else if (pieces.length > 1 || (!i && ALONE.test(piece))) sizes.push(...sizesIn(piece))
    }
  }
  if (!sizes.length && !per.length && !found.size) return []
  let things = once(sizes)
  if (per.length && unitOf(per[0].unit!) !== 'serving') {
    // "Per 100 g", and a serving is 15 g: then there are 6.67 of them in it.
    const same = things.find((s) => dimensionOf(s.unit!) && dimensionOf(s.unit!) === dimensionOf(per[0].unit!))
    things = once([...per, ...(same ? things.filter((s) => s !== same).map((s) => ({ ...s, n: (s.n * per[0].n) / same.n })) : [])])
  } else if (per.length || !things.length) things = once([{ n: 1, unit: 'serving' }, ...things])
  // Three cookies of cookies: a number alone will mean those, and not servings.
  const called = new Set(name.split(/[._\s]+/).map(unitOf))
  const first = things.find((s) => !isMeasure(s.unit!) && called.has(unitOf(s.unit!)))
  return [...(first ? [first] : []), ...things.filter((s) => s !== first), ...found.values()]
}

/** Written so that it is read as the same again. */
export function packetText(same: Same[], label: (tag: string) => string): string {
  const say = (s: Same) => `${Math.round(s.n * 1000) / 1000}${s.unit ? ` ${s.unit}` : ''}`
  return [same.filter((s) => !s.tag).map(say).join(' = '), ...same.filter((s) => s.tag).map((s) => (dimensionOf(s.unit ?? '') === 'energy' ? say(s) : `${label(s.tag!).toLowerCase()} ${say(s)}`))].filter(Boolean).join(', ')
}
/** What a number alone can count, if there is a choice. */
export const countable = (same: Same[] = []) => waysOf(same).filter((s) => !s.tag && !isMeasure(s.unit))

type Printed = Pick<Tracker, 'same' | 'sameWas'>
/** What to store when something else stands on a packet from now on. With `old`, what was logged with this one is read with the new one too. */
export function repack({ same, sameWas = [] }: Printed, next: Same[] | undefined, now: number, old: boolean): Printed {
  const was = old ? sameWas : [...sameWas.filter((w) => w.until < now), { until: now, same }]
  // Both are always stored together, so that two devices never mix them up.
  return { same: next?.length ? next : undefined, sameWas: was.length ? was : undefined }
}
/** Lets go of one that was kept: what was logged with it is read with the one that came after. */
export function unpack({ same, sameWas = [] }: Printed, until: number): Printed {
  const was = sameWas.filter((w) => w.until !== until)
  return { same, sameWas: was.length ? was : undefined }
}
