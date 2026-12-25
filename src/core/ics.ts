import type { Nudge } from './types'
import { pad } from './time'

/**
 * A web app cannot remind anyone while it is closed, unless a server pushes to it. A calendar can, on every
 * device and without an account. So a nudge can leave as a repeating calendar entry with an alarm.
 */
export function toCalendar(nudges: Nudge[], link: string, now = Date.now()): string {
  const esc = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n')
  const d = new Date(now)
  const date = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  const stamp = d.toISOString().replace(/[-:]|\.\d+/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Time It//Prototype//EN', 'CALSCALE:GREGORIAN']
  for (const n of nudges) {
    if (n.when.kind !== 'clock') continue
    const { minute } = n.when
    lines.push(
      'BEGIN:VEVENT', `UID:${n.id}@time-it`, `DTSTAMP:${stamp}`,
      // No time zone: 22:30 means 22:30 wherever the person is.
      `DTSTART:${date}T${pad(Math.floor(minute / 60))}${pad(minute % 60)}00`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY',
      `SUMMARY:${esc(n.text)}`, `DESCRIPTION:${esc(link)}`, `URL:${link}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(n.text)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.flatMap(fold).join('\r\n') + '\r\n'
}

/** Lines longer than 75 bytes continue on the next one, without cutting a character in half. */
function fold(line: string): string[] {
  const out: string[] = []
  let part = ''
  let size = 0
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length
    if (size + b > 74) {
      out.push(part)
      part = ' '
      size = 1
    }
    part += ch
    size += b
  }
  return [...out, part]
}
