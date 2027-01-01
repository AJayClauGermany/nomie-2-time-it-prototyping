import { fromBase64, toBase64, utf8 } from './crypto'

/** What is kept of a PIN: enough to check one, and too slow to try all of them quickly. */
export interface Pin {
  salt: string
  hash: string
  rounds: number
}
async function hash(pin: string, salt: Uint8Array<ArrayBuffer>, rounds: number) {
  const key = await crypto.subtle.importKey('raw', utf8(pin), 'PBKDF2', false, ['deriveBits'])
  return toBase64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256)))
}
export async function makePin(pin: string, rounds = 600_000): Promise<Pin> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { salt: toBase64(salt), hash: await hash(pin, salt, rounds), rounds }
}
export const isPin = async (pin: string, p: Pin) => (await hash(pin, fromBase64(p.salt), p.rounds)) === p.hash
/** How long to wait after so many wrong ones, in milliseconds. */
export const waitAfter = (wrong: number) => (wrong < 5 ? 0 : Math.min(60, 2 ** (wrong - 5)) * 30_000)
