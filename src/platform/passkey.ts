import { fromBase64, toBase64, utf8 } from '../core/crypto'

/** The lock of the system: a face, a finger, or the code of the device. Nothing about it ever reaches this page. */
export async function canUseSystem(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
  } catch {
    return false
  }
}
const challenge = () => crypto.getRandomValues(new Uint8Array(32))
/** Makes a key that only this device has. Returns its name, or nothing if the person changed their mind. */
export async function makeKey(): Promise<string | undefined> {
  try {
    const key = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Time It' }, user: { id: utf8('time-it-lock'), name: 'Time It on this device', displayName: 'Time It' }, challenge: challenge(),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60_000,
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      },
    })) as PublicKeyCredential | null
    return key ? toBase64(new Uint8Array(key.rawId)) : undefined
  } catch {
    return
  }
}
/** Whether the system says it is them. */
export async function askSystem(key: string): Promise<boolean> {
  try {
    const answer = (await navigator.credentials.get({
      publicKey: { challenge: challenge(), allowCredentials: [{ type: 'public-key', id: fromBase64(key), transports: ['internal'] }], userVerification: 'required', timeout: 60_000 },
    })) as PublicKeyCredential | null
    if (!answer) return false
    // The third bit: the person was asked, and not only the device touched.
    return (new Uint8Array((answer.response as AuthenticatorAssertionResponse).authenticatorData)[32] & 4) === 4
  } catch {
    return false
  }
}
