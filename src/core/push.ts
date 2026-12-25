import { fromBase64, join, toBase64, utf8 } from './crypto'

/**
 * Web Push without a server that has to be trusted. Normally the sender of a push is a company's server, which knows
 * what it says. Here the device is its own sender: it encrypts the message to itself and signs it, long before it is
 * due. All a relay does is to post a sealed envelope at a given time. It learns when, never what.
 */
type Bytes = Uint8Array<ArrayBuffer>

/** Where a browser can be reached, and the keys to write to it. */
export interface Target {
  endpoint: string
  p256dh: string
  auth: string
}
/** Everything a relay needs to know. */
export interface Envelope {
  endpoint: string
  authorization: string
  body: string
}

const P256 = { name: 'ECDH', namedCurve: 'P-256' } as const
const SIZE = 1200

async function hkdf(salt: Bytes, secret: BufferSource, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/** RFC 8291. `fixed` is only for checking it against the example in there. */
export async function sealPush(to: Target, message: Bytes, fixed?: { salt: Bytes; keys: CryptoKeyPair; size: number }): Promise<Bytes> {
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const own = fixed?.keys ?? (await crypto.subtle.generateKey(P256, false, ['deriveBits']))
  const ownPublic = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey))
  const theirs = fromBase64(to.p256dh)
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, P256, false, []) }, own.privateKey, 256)
  const secret = await hkdf(fromBase64(to.auth), shared, join(utf8('WebPush: info\0'), theirs, ownPublic), 32)
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const nonce = await hkdf(salt, secret, utf8('Content-Encoding: nonce\0'), 12)
  // Filled up to one size, so that its length says nothing about what is in it.
  const filled = new Uint8Array(Math.max(message.length + 1, fixed?.size ?? SIZE))
  filled.set(message)
  filled[message.length] = 2
  const header = new Uint8Array(21)
  header.set(salt)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = ownPublic.length
  return join(header, ownPublic, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, filled)))
}

const SIGN = { name: 'ECDSA', namedCurve: 'P-256' } as const
export interface Sender {
  public: string
  private: JsonWebKey
}
export async function newSender(): Promise<Sender> {
  const keys = await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])
  return { public: toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))), private: await crypto.subtle.exportKey('jwk', keys.privateKey) }
}

/** RFC 8292. `about` has to be an address by the rules of Apple. It is the one of the app, nobody's own. */
export async function signPush(sender: Sender, endpoint: string, about: string, until: number): Promise<string> {
  const part = (o: object) => toBase64(utf8(JSON.stringify(o)))
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(until / 1000), sub: about })}`
  const key = await crypto.subtle.importKey('jwk', sender.private, SIGN, false, ['sign'])
  const signed = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(text))
  return `vapid t=${text}.${toBase64(new Uint8Array(signed))}, k=${sender.public}`
}

/** Written so that Safari can show it by itself, and our service worker everywhere else. */
export interface PushText {
  title: string
  body: string
  tag: string
  /** Opened by a tap. */
  navigate: string
  actions: { action: string; title: string; navigate: string }[]
}
/** `at` is when it is due by the clock of this device, which the signature has to outlast. */
export async function envelope(to: Target, sender: Sender, about: string, text: PushText, at: number): Promise<Envelope> {
  const message = utf8(JSON.stringify({ web_push: 8030, notification: text }))
  return { endpoint: to.endpoint, authorization: await signPush(sender, to.endpoint, about, at + 60 * 60_000), body: toBase64(await sealPush(to, message)) }
}
