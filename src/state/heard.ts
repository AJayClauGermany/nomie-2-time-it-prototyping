/** Whoever wants to know that something was written. Apart from everything else, so that writing depends on nobody who listens. */
type Hears = (text: string) => void
const all: Hears[] = []
export const onNote = (f: Hears) => void all.push(f)
export const tellNote = (text: string) => {
  // After it was saved and shown, whatever they do with it.
  if (all.length && text.trim()) setTimeout(() => all.forEach((f) => f(text)))
}
