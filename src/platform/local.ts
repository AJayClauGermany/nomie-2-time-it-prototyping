/** Small settings of this device, readable before anything else has loaded. */
export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`time-it:${key}`)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  try {
    if (value === undefined) localStorage.removeItem(`time-it:${key}`)
    else localStorage.setItem(`time-it:${key}`, JSON.stringify(value))
  } catch {
    // Private windows may refuse. Nothing here is worth failing for.
  }
}
