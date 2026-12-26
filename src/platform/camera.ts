import { capture } from './permissions.svelte'

type Detector = { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }

/** Reads QR codes from the camera until one is found that `use` accepts. Safari has no reader, so it gets one. */
export async function scan(video: HTMLVideoElement, use: (text: string) => boolean): Promise<() => void> {
  const stream = await capture({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } })
  video.srcObject = stream
  await video.play()
  let on = true
  const stop = () => {
    on = false
    for (const t of stream.getTracks()) t.stop()
    video.srcObject = null
  }
  const Native = (globalThis as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector
  const native = Native && (await Native.getSupportedFormats().catch(() => [] as string[])).includes('qr_code') ? new Native({ formats: ['qr_code'] }) : undefined
  const read = native ? undefined : await reader()
  const look = async () => (native ? (await native.detect(video))[0]?.rawValue : read!(video, video.videoWidth, video.videoHeight, 720))
  void (async () => {
    while (on) {
      const found = await look().catch(() => undefined)
      if (on && found && use(found)) return stop()
      await new Promise((r) => setTimeout(r, 120))
    }
  })()
  return stop
}

async function reader() {
  const { default: read } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  return (what: CanvasImageSource, w: number, h: number, most: number) => {
    const k = Math.min(1, most / Math.max(w, h))
    canvas.width = Math.round(w * k)
    canvas.height = Math.round(h * k)
    if (!canvas.width) return
    g.drawImage(what, 0, 0, canvas.width, canvas.height)
    return read(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' })?.data
  }
}

/** Reads the code in a photo. That needs no permission, since the phone's own camera takes it. */
export async function readPhoto(file: File): Promise<string | undefined> {
  const image = await createImageBitmap(file)
  const read = await reader()
  // A photo has far more detail than needed. If the small one says nothing, the code may be a small part of it.
  const found = [800, 1600, 2600].reduce<string | undefined>((have, most) => have ?? (read(image, image.width, image.height, most) || undefined), undefined)
  image.close()
  return found
}
