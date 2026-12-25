/** Ids that sort by the time they were made, so rows arrive roughly in order. */
export function newId(now = Date.now()): string {
  const random = crypto.getRandomValues(new Uint8Array(8))
  return now.toString(36).padStart(9, '0') + [...random].map((b) => (b % 36).toString(36)).join('')
}
