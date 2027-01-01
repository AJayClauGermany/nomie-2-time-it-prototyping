import { capture } from './permissions.svelte'
import { sha256 } from '../core/crypto'
import { getLocal, putBlob, putLocal, getBlob } from './db'

export interface Kept {
  id: string
  type: string
  bytes: number
  thumb?: string
  seconds?: number
}

/**
 * Pictures are drawn again before they are kept. That drops everything hidden in the file, such as where it was
 * taken, and brings a phone picture from 4 MB to a few hundred kB.
 */
export async function keepPicture(file: Blob, longest = 1600): Promise<Kept> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const draw = async (max: number, quality: number) => {
    const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * k))
    canvas.height = Math.max(1, Math.round(bitmap.height * k))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    // Safari cannot write WebP and silently returns PNG, which is far larger. JPEG works everywhere.
    return new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not read this picture'))), 'image/jpeg', quality))
  }
  const [full, small] = [await draw(longest, 0.82), await draw(240, 0.6)]
  bitmap.close()
  return keep(full, { thumb: await dataUrl(small) })
}

export async function keep(blob: Blob, more: Partial<Kept> = {}): Promise<Kept> {
  const data = await blob.arrayBuffer()
  const id = await sha256(data)
  // Safari has lost Blobs stored in IndexedDB before. Plain bytes are safe.
  await putBlob({ id, type: blob.type.split(';')[0], data })
  return { id, type: blob.type.split(';')[0], bytes: data.byteLength, ...more }
}

/** A face for a tracker or a person: square, and so small that it can travel with the card itself. */
export async function face(file: Blob, size = 128): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const from = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  // JPEG knows no holes, and would fill them with black.
  c.fillStyle = '#fff'
  c.fillRect(0, 0, size, size)
  c.drawImage(bitmap, (bitmap.width - from) / 2, (bitmap.height - from) / 2, from, from, 0, 0, size, size)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.8)
}
/** The same for one that comes as text, if it is large. One that cannot be read is left out. */
export async function smallPicture(url: string): Promise<string | undefined> {
  if (url.length < 12_000) return url
  const [head, data] = url.split(',')
  try {
    return await face(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: /data:([^;]+)/.exec(head)?.[1] }))
  } catch {
    return undefined
  }
}

const dataUrl = (b: Blob) =>
  new Promise<string>((ok) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.readAsDataURL(b)
  })

export async function mediaUrl(id: string): Promise<string | null> {
  const b = await getBlob(id)
  return b ? URL.createObjectURL(new Blob([b.data], { type: b.type })) : null
}

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

export interface Recording {
  /** 0 to 1, for something that moves while speaking. */
  level: () => number
  started: number
  stop: () => Promise<Kept | null>
  /** Puts what was said so far aside, for `rescue`. */
  leave: () => void
}

const RESCUE = 'unfinished-recording'
/** Held while recording, so that another tab does not take a recording that is still going on for a lost one. */
const LOCK = 'time-it:recording'

/** Records voice. What was said so far is written down every few seconds, so a closed tab loses little. */
export async function record(): Promise<Recording> {
  const stream = await capture({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  // Opus in WebM plays everywhere now, but WebKitGTK only records MP4.
  const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 })
  const chunks: Blob[] = []
  let sinceSaved = 0
  let free = () => {}
  void navigator.locks?.request(LOCK, () => new Promise<void>((ok) => (free = ok)))
  const secondsNow = () => Math.round((performance.now() - started) / 1000)
  const aside = async () => putLocal(RESCUE, { data: await new Blob(chunks).arrayBuffer(), type: rec.mimeType, seconds: secondsNow() })
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
    if (++sinceSaved % 3 === 0 && rec.state === 'recording') void aside()
  }
  const audio = new AudioContext()
  const meter = audio.createAnalyser()
  meter.fftSize = 512
  audio.createMediaStreamSource(stream).connect(meter)
  const samples = new Uint8Array(meter.fftSize)
  rec.start(1000)
  const started = performance.now()
  const close = () => {
    for (const t of stream.getTracks()) t.stop()
    void audio.close()
    free()
  }
  return {
    started,
    level: () => {
      meter.getByteTimeDomainData(samples)
      let sum = 0
      for (const s of samples) sum += ((s - 128) / 128) ** 2
      return Math.min(1, Math.sqrt(sum / samples.length) * 4)
    },
    stop: () =>
      new Promise((ok) => {
        rec.onstop = async () => {
          const seconds = secondsNow()
          const blob = new Blob(chunks, { type: rec.mimeType })
          const kept = blob.size ? await keep(blob, { seconds }) : null
          await putLocal(RESCUE, undefined)
          close()
          ok(kept)
        }
        rec.stop()
      }),
    leave: () => {
      rec.onstop = () => void aside().then(close)
      rec.stop()
    },
  }
}

/** A recording that was cut off, by closing the app or going to another screen. */
export async function rescue(): Promise<Kept | null> {
  const take = async () => {
    const r = await getLocal<{ data: ArrayBuffer; type: string; seconds: number }>(RESCUE)
    if (!r) return null
    await putLocal(RESCUE, undefined)
    return keep(new Blob([r.data], { type: r.type }), { seconds: r.seconds })
  }
  return navigator.locks ? navigator.locks.request(LOCK, { ifAvailable: true }, (free) => (free ? take() : null)) : take()
}
