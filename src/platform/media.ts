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
  cancel: () => void
}

const RESCUE = 'unfinished-recording'

/** Records voice. What was said so far is written down every few seconds, so a closed tab loses little. */
export async function record(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  // Opus in WebM plays everywhere now, but WebKitGTK only records MP4.
  const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 })
  const chunks: Blob[] = []
  let sinceSaved = 0
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
    if (++sinceSaved % 4 === 0) void new Blob(chunks).arrayBuffer().then((data) => putLocal(RESCUE, { data, type: rec.mimeType }))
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
    void putLocal(RESCUE, undefined)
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
          const seconds = Math.round((performance.now() - started) / 1000)
          const blob = new Blob(chunks, { type: rec.mimeType })
          const kept = blob.size ? await keep(blob, { seconds }) : null
          close()
          ok(kept)
        }
        rec.stop()
      }),
    cancel: () => {
      rec.onstop = null
      if (rec.state !== 'inactive') rec.stop()
      close()
    },
  }
}

/** A recording that was cut off by closing the app. */
export async function rescue(): Promise<Kept | null> {
  const r = (await getLocal(RESCUE)) as { data: ArrayBuffer; type: string } | undefined
  if (!r) return null
  await putLocal(RESCUE, undefined)
  return keep(new Blob([r.data], { type: r.type }))
}
