/** One short message at a time, with a way back. */
class Toast {
  text = $state('')
  undo = $state.raw<(() => void) | undefined>()
  #timer: ReturnType<typeof setTimeout> | undefined
  show(text: string, undo?: () => void) {
    clearTimeout(this.#timer)
    this.text = text
    this.undo = undo
    this.#timer = setTimeout(() => this.hide(), undo ? 7000 : 4000)
  }
  hide() {
    this.text = ''
    this.undo = undefined
  }
}
export const toast = new Toast()
export const say = (text: string, undo?: () => void) => toast.show(text, undo)
