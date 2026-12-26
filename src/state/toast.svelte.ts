interface More {
  name: string
  run: () => void
}
/** One short message at a time, with a way back. */
class Toast {
  text = $state('')
  undo = $state.raw<(() => void) | undefined>()
  /** One more thing that can be done about it. */
  more = $state.raw<More | undefined>()
  #timer: ReturnType<typeof setTimeout> | undefined
  #since = 0
  constructor() {
    // Whoever goes to another screen has moved on. Not if the message is the reason for going there.
    if (typeof window !== 'undefined') addEventListener('hashchange', () => performance.now() - this.#since > 800 && this.hide())
  }
  show(text: string, undo?: () => void, more?: More) {
    clearTimeout(this.#timer)
    this.#since = performance.now()
    this.text = text
    this.undo = undo
    this.more = more
    this.#timer = setTimeout(() => this.hide(), undo ? 7000 : 4000)
  }
  hide() {
    this.text = ''
    this.undo = undefined
    this.more = undefined
  }
}
export const toast = new Toast()
export const say = (text: string, undo?: () => void, more?: More) => toast.show(text, undo, more)
