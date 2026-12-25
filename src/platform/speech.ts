/**
 * Speech to text that browsers already have. On most of them the sound goes to the browser's maker, so it is off
 * until someone turns it on, and what is known about where it runs is shown. The microphone key of a phone's
 * keyboard does the same job without the app being involved at all.
 */
interface Recogniser {
  lang: string
  continuous: boolean
  interimResults: boolean
  processLocally?: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type Maker = (new () => Recogniser) & { available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string> }
const maker = () => (globalThis as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }).SpeechRecognition ?? (globalThis as { webkitSpeechRecognition?: Maker }).webkitSpeechRecognition

export const canListen = () => !!maker()

/** Whether the browser can be asked to keep speech on the device. Asking is left until someone turns it on: headless
 * Chromium crashes on the question. */
export const mayStay = () => !!maker() && 'processLocally' in (maker() as unknown as { prototype: object }).prototype

/** 'here' only if the browser promises that nothing leaves the device. */
export async function where(): Promise<'here' | 'unknown' | 'none'> {
  const M = maker()
  if (!M) return 'none'
  try {
    return (await M.available?.({ langs: [navigator.language], processLocally: true })) === 'available' ? 'here' : 'unknown'
  } catch {
    return 'unknown'
  }
}

export async function listen(heard: (text: string, final: boolean) => void): Promise<() => void> {
  const M = maker()
  if (!M) return () => {}
  const r = new M()
  r.lang = navigator.language
  r.continuous = true
  r.interimResults = true
  if ((await where()) === 'here') r.processLocally = true
  let on = true
  r.onresult = (e) => {
    let text = ''
    let final = true
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript
      final &&= e.results[i].isFinal
    }
    heard(text.trim(), final)
  }
  r.onerror = () => (on = false)
  // Browsers stop on their own after a pause.
  r.onend = () => on && r.start()
  r.start()
  return () => {
    on = false
    r.stop()
  }
}
