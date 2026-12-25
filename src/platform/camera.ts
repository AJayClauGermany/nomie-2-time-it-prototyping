type Detector = { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }

/** Reads QR codes from the camera until one is found that `use` accepts. Safari has no reader, so it gets one. */
export async function scan(video: HTMLVideoElement, use: (text: string) => boolean): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } })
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
  let look: () => Promise<string | undefined>
  if (native) look = async () => (await native.detect(video))[0]?.rawValue
  else {
    const { default: read } = await import('jsqr')
    const canvas = document.createElement('canvas')
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    look = async () => {
      const k = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight))
      canvas.width = Math.round(video.videoWidth * k)
      canvas.height = Math.round(video.videoHeight * k)
      if (!canvas.width) return
      g.drawImage(video, 0, 0, canvas.width, canvas.height)
      return read(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' })?.data
    }
  }
  void (async () => {
    while (on) {
      const found = await look().catch(() => undefined)
      if (on && found && use(found)) return stop()
      await new Promise((r) => setTimeout(r, 120))
    }
  })()
  return stop
}
