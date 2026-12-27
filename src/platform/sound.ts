import { RATE } from '../models/speech'
import { getBlob } from './db'

/** A recording as the speech model wants it: one channel, 16,000 samples a second. The browser does the work. */
export async function soundOf(id: string): Promise<Float32Array | null> {
  const b = await getBlob(id)
  if (!b) return null
  const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(b.data.slice(0))
  const out = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const from = buffer.getChannelData(c)
    for (let i = 0; i < out.length; i++) out[i] += from[i] / buffer.numberOfChannels
  }
  return out
}
