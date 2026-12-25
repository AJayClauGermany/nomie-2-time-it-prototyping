/** Encryption with what every browser has. AES-GCM for contents, PBKDF2 to turn a passphrase into a key. */
type Bytes = Uint8Array<ArrayBuffer>

export const utf8 = (s: string): Bytes => new TextEncoder().encode(s)
export const text = (b: BufferSource) => new TextDecoder().decode(b)

export function toBase64(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
export function fromBase64(s: string): Bytes {
  return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
}

export function join(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export async function sha256(data: BufferSource): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const randomKey = () => crypto.getRandomValues(new Uint8Array(32))

/** Separate keys for separate jobs from one secret, so that knowing a room's name says nothing about its key. */
export async function derive(secret: Bytes, purpose: string): Promise<Bytes> {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8(`time-it/${purpose}`) }, base, 256))
}

export const aesKey = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])

export async function passphraseKey(pass: string, salt: Bytes, rounds = 600_000) {
  const base = await crypto.subtle.importKey('raw', utf8(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function seal(key: CryptoKey, data: Bytes, about = ''): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(about) }, key, data)))
}
export async function open(key: CryptoKey, data: Bytes, about = ''): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: utf8(about) }, key, data.subarray(12)))
}

async function through(data: BufferSource, stream: GenericTransformStream): Promise<Bytes> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream as ReadableWritablePair<Bytes, Bytes>)).arrayBuffer())
}
export const zip = (data: BufferSource) => through(data, new CompressionStream('deflate-raw'))
export const unzip = (data: BufferSource) => through(data, new DecompressionStream('deflate-raw'))
