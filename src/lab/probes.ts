import { canListen, mayStay } from '../platform/speech'
import { scriptUrl } from '../platform/trusted'

/** Finds out what this browser can really do, by doing it where that is possible without asking for permission. */
export interface Probe {
  id: string
  name: string
  /** What the app uses it for, and what happens without it. */
  use: string
  run: () => Promise<Result> | Result
}
export type Result = { ok: 'yes' | 'no' | 'partly'; say?: string }

const yes = (say?: string): Result => ({ ok: 'yes', say })
const no = (say?: string): Result => ({ ok: 'no', say })
const has = (x: unknown): Result => (x ? yes() : no())
const css = (...q: string[]) => () => has(q.every((x) => CSS.supports(x)))
const g = globalThis as Record<string, unknown>

async function worker(code: string, wait = 1500): Promise<unknown> {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  const w = new Worker(scriptUrl(url))
  try {
    return await new Promise((ok, fail) => {
      w.onmessage = (e) => ok(e.data)
      w.onerror = (e) => fail(new Error(e.message || 'blocked'))
      setTimeout(() => fail(new Error('no answer')), wait)
    })
  } finally {
    w.terminate()
    URL.revokeObjectURL(url)
  }
}

export const groups: { name: string; probes: Probe[] }[] = [
  {
    name: 'Keeping data',
    probes: [
      { id: 'secure', name: 'Secure context', use: 'Needed for encryption, microphone, offline use. Missing on http:// addresses in a home network', run: () => (isSecureContext ? yes(location.protocol) : no(location.protocol)) },
      {
        id: 'idb', name: 'IndexedDB', use: 'Everything is stored here', run: async () => {
          const name = 'time-it-probe'
          const t = performance.now()
          const db = await new Promise<IDBDatabase>((ok, fail) => {
            const r = indexedDB.open(name, 1)
            r.onupgradeneeded = () => r.result.createObjectStore('x')
            r.onsuccess = () => ok(r.result)
            r.onerror = () => fail(r.error)
          })
          await new Promise<void>((ok, fail) => {
            const tx = db.transaction('x', 'readwrite')
            for (let i = 0; i < 2000; i++) tx.objectStore('x').put({ i, text: 'a note of ordinary length #mood(4)' }, i)
            tx.oncomplete = () => ok()
            tx.onerror = () => fail(tx.error)
          })
          db.close()
          indexedDB.deleteDatabase(name)
          return yes(`2000 rows in ${Math.round(performance.now() - t)} ms`)
        },
      },
      {
        id: 'persist', name: 'Protected storage', use: 'Without it, Safari may clear sites that were not opened for 7 days, unless added to the Home Screen', run: async () => {
          if (!navigator.storage?.persisted) return no('No way to ask')
          return (await navigator.storage.persisted()) ? yes('Protected') : { ok: 'partly', say: 'Not granted yet' }
        },
      },
      {
        id: 'room', name: 'Room', use: 'Shown under Your data', run: async () => {
          if (!navigator.storage?.estimate) return no('Unknown')
          const e = await navigator.storage.estimate()
          return yes(`${((e.usage ?? 0) / 1e6).toFixed(1)} MB of ${((e.quota ?? 0) / 1e9).toFixed(0)} GB`)
        },
      },
      { id: 'opfs', name: 'Private file system', use: 'Not used, because WebKitGTK lacks it', run: async () => {
        try {
          await navigator.storage.getDirectory()
          return yes()
        } catch (e) {
          return no(e instanceof Error ? e.message.slice(0, 60) : undefined)
        }
      } },
      { id: 'sw', name: 'Works offline', use: 'Opens without a connection', run: async () => (!('serviceWorker' in navigator) ? no() : (await navigator.serviceWorker.getRegistration())?.active ? yes('Ready') : { ok: 'partly', say: 'Possible, not set up here' }) },
      { id: 'standalone', name: 'Installed', use: 'On the Home Screen, storage is kept for good', run: () => (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone ? yes() : { ok: 'partly', say: 'Runs in a browser tab' }) },
    ],
  },
  {
    name: 'Between devices',
    probes: [
      {
        id: 'rtc', name: 'Direct connection', use: 'Phone to laptop in the same network, without a server', run: async () => {
          if (typeof RTCPeerConnection === 'undefined') return no('Uses the relay or a file instead')
          const [a, b] = [new RTCPeerConnection(), new RTCPeerConnection()]
          try {
            const t = performance.now()
            a.onicecandidate = (e) => e.candidate && void b.addIceCandidate(e.candidate)
            b.onicecandidate = (e) => e.candidate && void a.addIceCandidate(e.candidate)
            const ch = a.createDataChannel('x')
            const open = new Promise<boolean>((ok) => {
              ch.onopen = () => ok(true)
              setTimeout(() => ok(false), 4000)
            })
            await a.setLocalDescription()
            await b.setRemoteDescription(a.localDescription!)
            await b.setLocalDescription()
            await a.setRemoteDescription(b.localDescription!)
            return (await open) ? yes(`Connected to itself in ${Math.round(performance.now() - t)} ms`) : no('Did not connect to itself')
          } finally {
            a.close()
            b.close()
          }
        },
      },
      { id: 'x25519', name: 'X25519', use: 'Modern key exchange', run: async () => {
        try {
          await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits'])
          return yes()
        } catch {
          return no()
        }
      } },
      { id: 'share', name: 'Share sheet with files', use: 'AirDrop or Quick Share. Otherwise the file is saved', run: () => {
        const f = new File(['x'], 'x.timeit.txt', { type: 'text/plain' })
        return navigator.canShare?.({ files: [f] }) ? yes() : no()
      } },
      { id: 'qr', name: 'Reads QR codes', use: 'Otherwise a small library is loaded when needed', run: () => has(g.BarcodeDetector) },
      { id: 'stream', name: 'Compression', use: 'Smaller files and transfers', run: () => has(typeof CompressionStream !== 'undefined') },
    ],
  },
  {
    name: 'Capturing',
    probes: [
      { id: 'rec', name: 'Records voice', use: 'Voice notes', run: () => {
        if (typeof MediaRecorder === 'undefined') return no()
        const t = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].filter((x) => MediaRecorder.isTypeSupported(x))
        return t.length ? yes(t.join(', ')) : no()
      } },
      { id: 'speech', name: 'Speech to text', use: 'Fills in the text of a voice note. The keyboard’s microphone works everywhere', run: () => (!canListen() ? no() : mayStay() ? yes('Can be asked to stay on the device') : { ok: 'partly', say: 'May send sound to the browser’s maker' }) },
      { id: 'geo', name: 'Location', use: 'Only if turned on', run: () => has(navigator.geolocation) },
      { id: 'cam', name: 'Camera', use: 'Pictures work without it, through the file picker', run: () => has(navigator.mediaDevices?.getUserMedia) },
    ],
  },
  {
    name: 'While the app is not in front',
    probes: [
      { id: 'wake', name: 'Keeps the screen on', use: 'Nightstand', run: () => has('wakeLock' in navigator) },
      { id: 'mediasession', name: 'Lock screen controls', use: 'Stop and lap from the lock screen, see “Pocket mode” below', run: () => has('mediaSession' in navigator) },
      { id: 'pip', name: 'Small floating window', use: 'Timer above other windows', run: () => (g.documentPictureInPicture ? yes('Any content') : document.pictureInPictureEnabled ? { ok: 'partly', say: 'Video only' } : no()) },
      { id: 'badge', name: 'Number on the icon', use: 'How many timers run', run: () => has('setAppBadge' in navigator) },
      { id: 'notify', name: 'Notifications', use: 'While the app is open but not in front, see More → Alerts', run: () => ('Notification' in window ? yes(Notification.permission) : no()) },
      { id: 'push', name: 'Notifications while closed', use: 'Through your own relay. iPhones allow it only for apps on the Home Screen', run: () => ('PushManager' in window ? ('declarativePush' in window || 'pushManager' in window ? yes('Declarative too') : yes()) : no()) },
      { id: 'session', name: 'Rings over music', use: 'Otherwise a bell may stop what else is playing', run: () => has((navigator as { audioSession?: unknown }).audioSession) },
      { id: 'trigger', name: 'Scheduled notifications', use: 'Would replace the relay. No browser has them', run: () => has('TimestampTrigger' in window) },
      { id: 'vibrate', name: 'Vibration', use: 'Confirms a tap. iPhones use a trick with a switch', run: () => has('vibrate' in navigator) },
    ],
  },
  {
    name: 'Safety',
    probes: [
      { id: 'worker', name: 'Worker from text', use: 'Plugins that only calculate', run: async () => {
        try {
          return (await worker('postMessage(6*7)')) === 42 ? yes() : no()
        } catch (e) {
          return no(e instanceof Error ? e.message : '')
        }
      } },
      // `.invalid` never resolves, so nothing leaves the device even where the policy is missing.
      { id: 'csp', name: 'Page may only talk to itself', use: 'Nothing on this page can send data elsewhere', run: async () => {
        try {
          await fetch('https://nobody.invalid/', { mode: 'no-cors', signal: AbortSignal.timeout(2500) })
          return no('A request got out')
        } catch (e) {
          return document.querySelector('meta[http-equiv="Content-Security-Policy"]') ? yes('Refused') : { ok: 'partly', say: e instanceof Error ? e.name : '' }
        }
      } },
      { id: 'tt', name: 'Trusted Types', use: 'No text can turn into code', run: () => has(g.trustedTypes) },
      { id: 'agents', name: 'Agents in the browser (WebMCP)', use: 'Off unless you turn it on', run: () => has((navigator as { modelContext?: unknown }).modelContext ?? (document as { modelContext?: unknown }).modelContext) },
    ],
  },
  {
    name: 'Looks and language',
    probes: [
      { id: 'temporal', name: 'Temporal', use: 'Would replace our time maths', run: () => has(g.Temporal) },
      { id: 'duration', name: 'Durations in every language', use: 'For translations later', run: () => has((Intl as { DurationFormat?: unknown }).DurationFormat) },
      { id: 'vt', name: 'View transitions', use: 'Not used yet', run: () => has('startViewTransition' in document) },
      { id: 'anchor', name: 'Anchored popups', use: 'Not used yet', run: css('anchor-name: --a') },
      { id: 'select', name: 'Menus that can be styled', use: 'Not used, since Safari lacks it', run: css('appearance: base-select') },
      { id: 'fields', name: 'Text fields that grow', use: 'The composer', run: css('field-sizing: content') },
      { id: 'lightdark', name: 'light-dark()', use: 'All colours', run: css('color: light-dark(#fff, #000)') },
      { id: 'closedby', name: 'Dialogs close by tapping outside', use: 'Done by hand where missing', run: () => has('closedBy' in HTMLDialogElement.prototype) },
      { id: 'discrete', name: 'Animates appearing', use: 'Sheets', run: css('transition-behavior: allow-discrete') },
    ],
  },
]
