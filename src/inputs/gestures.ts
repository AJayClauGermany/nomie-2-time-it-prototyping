// From svelte-time-tracker-ui-options, src/lib/core/gestures.ts.
import type { Attachment } from 'svelte/attachments'
import { clamp, mod } from '../core/time'

export interface DragPoint {
  /** Position: SVG user units on an <svg>, px from the top left on anything else. */
  x: number
  y: number
  /** Total movement since the press, and since the last event. Same units. */
  dx: number
  dy: number
  mx: number
  my: number
  /** Total movement in CSS px on the page. Use these when the dragged element itself moves. */
  px: number
  py: number
  /** Size of the surface in the same units. */
  w: number
  h: number
  event: PointerEvent
}

export interface DragOptions {
  /** Return false to ignore the press. */
  start?: (p: DragPoint) => boolean | void
  move: (p: DragPoint) => void
  /** `moved` is false for a tap. */
  end?: (p: DragPoint, moved: boolean) => void
  /** What the browser may still do with a touch. Default none; 'pan-y' lets the page scroll past a sideways control. */
  touch?: string
}

/**
 * Focus an element that was just pressed, so the arrow keys carry on from there, without scrolling to it and
 * without a focus ring under the finger. The ring comes back with the first key.
 */
export function focusQuietly(el: HTMLElement | SVGElement | null) {
  if (!el) return
  const loud = () => {
    el.removeAttribute('data-quiet')
    el.removeEventListener('keydown', loud)
    el.removeEventListener('blur', loud)
  }
  el.setAttribute('data-quiet', '')
  el.addEventListener('keydown', loud)
  el.addEventListener('blur', loud)
  el.focus({ preventScroll: true })
}

/** One-finger drag with pointer capture. Works for mouse, touch and pen. */
export function drag({ start, move, end, touch = 'none' }: DragOptions): Attachment<HTMLElement | SVGElement> {
  return (el) => {
    let id: number | null = null
    let from = { x: 0, y: 0 }
    let prev = from
    let press = { x: 0, y: 0 }
    let moved = false
    el.style.touchAction = touch

    const locate = (e: PointerEvent) => {
      const svg = el instanceof SVGSVGElement ? el : (el as SVGElement).ownerSVGElement
      const m = svg?.getScreenCTM()
      if (svg && m) {
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
        return { x: p.x, y: p.y, w: svg.viewBox.baseVal.width, h: svg.viewBox.baseVal.height }
      }
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }
    }
    const point = (e: PointerEvent): DragPoint => {
      const p = locate(e)
      const out = {
        ...p, dx: p.x - from.x, dy: p.y - from.y, mx: p.x - prev.x, my: p.y - prev.y,
        px: e.clientX - press.x, py: e.clientY - press.y, event: e,
      }
      prev = p
      return out
    }
    const down = (ev: Event) => {
      const e = ev as PointerEvent
      if (id !== null || e.button !== 0) return
      from = prev = locate(e)
      press = { x: e.clientX, y: e.clientY }
      moved = false
      if (start?.(point(e)) === false) return
      id = e.pointerId
      el.setPointerCapture(id)
      focusQuietly(el.closest<HTMLElement | SVGElement>('[tabindex]'))
      e.preventDefault()
      e.stopPropagation()
    }
    const go = (ev: Event) => {
      const e = ev as PointerEvent
      if (e.pointerId !== id) return
      const p = point(e)
      if (Math.hypot(p.px, p.py) > 3) moved = true
      move(p)
    }
    const up = (ev: Event) => {
      const e = ev as PointerEvent
      if (e.pointerId !== id) return
      id = null
      end?.(point(e), moved)
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', go)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', go)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
  }
}

/** Angle of a point around a centre, in degrees. 0 is 12 o'clock, clockwise. */
export const angleAt = (p: { x: number; y: number }, cx: number, cy: number) =>
  mod((Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90, 360)

/** Press and hold to repeat, speeding up the longer it is held. A tap fires once. */
export function holdRepeat(fire: () => void): Attachment<HTMLElement> {
  return (el) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = () => clearTimeout(timer)
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      stop()
      fire()
      let wait = 160
      const again = () => {
        fire()
        wait = Math.max(40, wait * 0.9)
        timer = setTimeout(again, wait)
      }
      timer = setTimeout(again, 420)
    }
    // Enter and Space arrive as a click with no pointer behind it.
    const key = (e: MouseEvent) => {
      if (e.detail === 0) fire()
    }
    const noMenu = (e: Event) => e.preventDefault()
    el.style.touchAction = 'manipulation'
    el.addEventListener('pointerdown', down)
    el.addEventListener('click', key)
    el.addEventListener('contextmenu', noMenu)
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(t, stop)
    return () => {
      stop()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('click', key)
      el.removeEventListener('contextmenu', noMenu)
      for (const t of ['pointerup', 'pointerleave', 'pointercancel']) el.removeEventListener(t, stop)
    }
  }
}

/**
 * Something else for a finger that stays: a tap does the usual, holding does more. A right click and the menu key do
 * the same, for those without a finger. Holding a button inside presses that button, since phones otherwise do nothing.
 */
export function longPress(fire: () => void, own = ''): Attachment<HTMLElement> {
  return (el) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let at = { x: 0, y: 0 }
    let fired = false
    /** The click that follows when the finger leaves. By then, something else may lie under it. */
    const swallow = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
      removeEventListener('click', swallow, true)
    }
    const letGo = () => setTimeout(() => removeEventListener('click', swallow, true), 60)
    // Fields need their own menu, and what moves by itself its own touch.
    const skips = (e: Event) => !!(e.target as Element).closest('input, textarea, select, label, a, [role=slider], .ask')
    const run = (target: Element) => {
      const button = target.closest('button')
      if (button && el.contains(button) && button !== el && !(own && button.matches(own))) button.click()
      else fire()
    }
    const cancel = () => {
      clearTimeout(timer)
      el.removeAttribute('data-press')
    }
    const down = (e: PointerEvent) => {
      fired = false
      if (e.button !== 0 || !e.isPrimary || skips(e)) return
      at = { x: e.clientX, y: e.clientY }
      const target = e.target as Element
      el.setAttribute('data-press', '')
      timer = setTimeout(() => {
        cancel()
        fired = true
        run(target)
        addEventListener('click', swallow, true)
        for (const t of ['pointerup', 'pointercancel']) addEventListener(t, letGo, { once: true })
      }, 450)
    }
    const move = (e: PointerEvent) => Math.hypot(e.clientX - at.x, e.clientY - at.y) > 10 && cancel()
    const menu = (e: MouseEvent) => {
      if (skips(e)) return
      e.preventDefault()
      // Phones send this while the finger is still down, a little earlier or later than the timer.
      if (fired || el.hasAttribute('data-press')) return
      fire()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('contextmenu', menu)
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(t, cancel)
    return () => {
      cancel()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('contextmenu', menu)
      for (const t of ['pointerup', 'pointerleave', 'pointercancel']) el.removeEventListener(t, cancel)
    }
  }
}

export interface SliderOptions {
  label: string
  value: number
  min: number
  max: number
  /** What a screen reader says for the value. */
  text: string
  /** Arrow keys. */
  step?: number
  /** Page Up and Page Down. */
  big?: number
  /** Run past the ends instead of stopping, as on a clock. `max` is then the last value before wrapping. */
  wrap?: boolean
  set: (next: number) => void
}

/** Slider role, value text and full keyboard control, to spread on the element that is dragged. */
export function slider({ label, value, min, max, text, step = 1, big = step * 10, wrap = false, set }: SliderOptions) {
  return {
    role: 'slider' as const,
    tabindex: 0,
    'aria-label': label,
    'aria-valuemin': min,
    'aria-valuemax': max,
    'aria-valuenow': Math.round(value),
    'aria-valuetext': text,
    onkeydown: (e: KeyboardEvent) => {
      const by: Record<string, number> = {
        ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: big, PageDown: -big,
      }
      let next: number
      if (e.key in by) next = value + by[e.key]
      else if (e.key === 'Home') next = min
      else if (e.key === 'End') next = max
      else return
      e.preventDefault()
      set(wrap ? min + mod(next - min, max - min + 1) : clamp(next, min, max))
    },
  }
}
