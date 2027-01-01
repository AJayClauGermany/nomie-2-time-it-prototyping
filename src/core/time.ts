import { locale } from '../lang/lang'
/** Time maths and formatting. No dependencies; `Temporal` can replace parts of this once WebKit has it. */
export const MIN = 60_000
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR

export const mod = (n: number, m: number) => ((n % m) + m) % m
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export const pad = (n: number) => String(n).padStart(2, '0')

/** Minutes east of UTC at a moment, on this device. */
export const dateOf = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })
export const offsetAt = (ms: number) => -new Date(ms).getTimezoneOffset()

/**
 * The day something belongs to. Days start at `dayStart` o'clock (4 by default), so a late evening counts as
 * the evening it was, and a night counts for the day you woke up.
 */
export function dayOf(ms: number, off = offsetAt(ms), dayStart = 4): string {
  return new Date(ms + off * MIN - dayStart * HOUR).toISOString().slice(0, 10)
}

/** When a day begins on this device. Goes through `Date`, so days with a clock change are 23 or 25 hours long. */
export function dayBegins(day: string, dayStart = 4): number {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, dayStart).getTime()
}

export function addDays(day: string, n: number): string {
  if (n === 1) return tomorrow(day)
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10)
}
/** Asked for the same few hundred days many thousand times while looking for patterns. */
function remembered<T>(f: (day: string) => T): (day: string) => T {
  const known = new Map<string, T>()
  return (day) => {
    let v = known.get(day)
    if (v === undefined) known.set(day, (v = f(day)))
    return v
  }
}
const tomorrow = remembered((day) => new Date(Date.parse(`${day}T12:00:00Z`) + DAY).toISOString().slice(0, 10))
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)
/** 0 is Sunday. */
export const weekday = remembered((day) => new Date(`${day}T12:00:00Z`).getUTCDay())

export function dayRange(from: string, until: string): string[] {
  const out: string[] = []
  for (let d = from; d <= until; d = addDays(d, 1)) out.push(d)
  return out
}

/** Minutes since midnight, where it happened. */
export const minuteOf = (ms: number, off = offsetAt(ms)) => mod(Math.floor((ms + off * MIN) / MIN), 1440)

/** "1:05:09", "25:00". Rounds down, as a running stopwatch does. */
export function hms(ms: number, always = false): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h || always ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** "7 h 45 min", "12 min", "40 s". */
export function human(ms: number): string {
  const s = Math.round(Math.abs(ms) / 1000)
  if (s < 60) return `${s} s`
  const m = Math.round(s / 60)
  const h = Math.floor(m / 60)
  return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`
}

/** "7:05 PM" or "19:05", from minutes since midnight. */
/** "3 min ago", for when the exact time does not matter. */
export function ago(then: number, now: number): string {
  const min = Math.floor((now - then) / MIN)
  return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : min < 60 * 24 ? `${Math.floor(min / 60)} h ago` : `${Math.floor(min / 60 / 24)} d ago`
}
export function clock(minute: number, hour12 = false): string {
  const m = mod(Math.round(minute), 1440)
  const h = Math.floor(m / 60)
  return hour12 ? `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}` : `${pad(h)}:${pad(m % 60)}`
}

/** Average of clock times. 23:50 and 0:10 make 0:00, not 12:00. */
export function meanMinute(minutes: number[]): number {
  if (!minutes.length) return NaN
  let x = 0
  let y = 0
  for (const m of minutes) {
    x += Math.cos((m / 1440) * 2 * Math.PI)
    y += Math.sin((m / 1440) * 2 * Math.PI)
  }
  return mod((Math.atan2(y, x) / (2 * Math.PI)) * 1440, 1440)
}

/** Shortest signed way from one clock time to another, in minutes. */
export const turnMinutes = (from: number, to: number) => mod(to - from + 720, 1440) - 720

/** Middle clock time, measured around the average so midnight is no edge. */
export function medianMinute(minutes: number[]): number {
  const centre = meanMinute(minutes)
  const d = minutes.map((m) => turnMinutes(centre, m)).sort((a, b) => a - b)
  if (!d.length) return NaN
  const mid = d.length >> 1
  return mod(centre + (d.length % 2 ? d[mid] : (d[mid - 1] + d[mid]) / 2), 1440)
}

/** Reads "7:45", "1:02:03", "45m", "1h 30m", "90" (minutes) as milliseconds. */
export function parseLength(text: string): number | null {
  const s = text.trim().toLowerCase()
  const colon = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(s)
  if (colon) {
    const [, a, b, c] = colon
    return (Number(a) * 3600 + Number(b) * 60 + Number(c ?? 0)) * 1000
  }
  const words = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d+)\s*s(?:ec(?:ond)?s?)?)?$/.exec(s)
  if (words && (words[1] || words[2] || words[3])) {
    return Math.round((Number(words[1] ?? 0) * 60 + Number(words[2] ?? 0)) * MIN + Number(words[3] ?? 0) * 1000)
  }
  return /^\d+$/.test(s) ? Number(s) * MIN : null
}

/**
 * More ways to write a length than Nomie has: `1:02:03.5`, `2d 3h`, `1h30`, `12.5s`, `450ms`. Nobody runs for 35 hours,
 * so `35:00` is minutes and seconds: two parts are hours and minutes only if there is such a time of day.
 */
export function readLength(text: string): number | null {
  const s = text.trim().toLowerCase()
  if (/^\d+(?::[0-5]?\d){1,3}(?:\.\d+)?$/.test(s)) {
    const parts = s.split(':').map(Number)
    if (parts.length === 2 && !s.includes('.') && parts[0] < 24) parts.push(0)
    const [sec, min = 0, h = 0, d = 0] = parts.toReversed()
    return Math.round((sec + min * 60 + h * 3600 + d * 86_400) * 1000)
  }
  const short = /^(\d+)\s*h\s*([0-5]?\d)$/.exec(s)
  if (short) return Number(short[1]) * HOUR + Number(short[2]) * MIN
  const words = /^(?:(\d+(?:\.\d+)?)\s*d(?:ays?)?)?\s*(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?)?\s*(?:(\d+)\s*ms)?$/.exec(s)
  if (words?.slice(1).some(Boolean)) {
    const [d, h, m, sec, ms] = words.slice(1).map((x) => Number(x ?? 0))
    return Math.round(d * DAY + h * HOUR + m * MIN + sec * 1000 + ms)
  }
  return parseLength(s)
}
/**
 * `23:00` can be a slow marathon or a quick five kilometres. Whichever is nearer to how long it usually takes is meant.
 */
export function likelyLength(text: string, usual?: number): number | null {
  const ms = readLength(text)
  if (!ms || !usual || !/^\s*\d+:[0-5]\d\s*$/.test(text)) return ms
  const [a, b] = text.split(':').map(Number)
  const far = (x: number) => (x ? Math.abs(Math.log(x / usual)) : Infinity)
  return [a * HOUR + b * MIN, a * MIN + b * 1000].sort((x, y) => far(x) - far(y))[0]
}
/** "28 min 30 s": for a length that was typed, where the seconds were meant. */
export const exact = (ms: number) => {
  const s = Math.round(ms / 100) / 10
  return s < 60 ? `${s} s` : s < 3600 && s % 60 ? `${Math.floor(s / 60)} min ${Math.round((s % 60) * 10) / 10} s` : human(ms)
}
