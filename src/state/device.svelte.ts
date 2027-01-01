import { load, save } from '../platform/local'

/** How this one device looks. Large text on a phone says nothing about a laptop, so none of it is synced. */
export const SIZES: [number, string][] = [[88, 'Smaller'], [100, 'Usual'], [115, 'Larger'], [130, 'Very large'], [150, 'Largest']]
class Looks {
  size = $state(load('size', 100))
  apply() {
    // Everything is in rem, except what has to fit a finger or the screen.
    document.documentElement.style.fontSize = `${(16 * this.size) / 100}px`
  }
  resize(size: number) {
    this.size = size
    save('size', size === 100 ? undefined : size)
    this.apply()
  }
}
export const looks = new Looks()
