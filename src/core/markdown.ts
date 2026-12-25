import { tokens, type Token } from './text'

/** The part of Markdown people use in notes, as data instead of HTML, so that nothing in a note can run. */
export type Inline =
  | { is: 'text'; text: string }
  | { is: 'b' | 'i' | 's' | 'code'; text: string }
  | { is: 'link'; text: string; href: string }
  | { is: 'token'; token: Token; text: string }
export type Block =
  | { is: 'p' | 'quote'; parts: Inline[] }
  | { is: 'h'; level: number; parts: Inline[] }
  | { is: 'list'; ordered: boolean; items: { parts: Inline[]; done?: boolean; line: number }[] }
  | { is: 'code'; text: string }
  | { is: 'rule' }

const MARKS = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(~~[^~\n]+~~)|(\*[^*\s][^*\n]*\*|(?<![\p{L}\p{N}_])_[^_\s][^_\n]*_(?![\p{L}\p{N}_]))|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>)]+[^\s<>).,!?])/gu

export function inline(text: string): Inline[] {
  const out: Inline[] = []
  const plain = (s: string) => {
    let at = 0
    for (const t of tokens(s)) {
      if (t.from > at) out.push({ is: 'text', text: s.slice(at, t.from) })
      out.push({ is: 'token', token: t, text: s.slice(t.from, t.to) })
      at = t.to
    }
    if (at < s.length) out.push({ is: 'text', text: s.slice(at) })
  }
  let at = 0
  for (const m of text.matchAll(MARKS)) {
    plain(text.slice(at, m.index))
    at = m.index + m[0].length
    if (m[1]) out.push({ is: 'code', text: m[1].slice(1, -1) })
    else if (m[2]) out.push({ is: 'b', text: m[2].slice(2, -2) })
    else if (m[3]) out.push({ is: 's', text: m[3].slice(2, -2) })
    else if (m[4]) out.push({ is: 'i', text: m[4].slice(1, -1) })
    else out.push({ is: 'link', text: m[5] ?? m[7].replace(/^https?:\/\//, ''), href: m[6] ?? m[7] })
  }
  plain(text.slice(at))
  return out
}

export function blocks(text: string): Block[] {
  const out: Block[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (!l.trim()) continue
    if (/^```/.test(l)) {
      const code: string[] = []
      while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i])
      out.push({ is: 'code', text: code.join('\n') })
      continue
    }
    const h = /^(#{1,3}) +(.+)$/.exec(l)
    if (h) {
      out.push({ is: 'h', level: h[1].length, parts: inline(h[2]) })
      continue
    }
    if (/^(-{3,}|\*{3,})$/.test(l.trim())) {
      out.push({ is: 'rule' })
      continue
    }
    const item = /^\s*(?:([-*•])|(\d+)[.)]) +(?:\[([ xX])\] +)?(.*)$/
    const first = item.exec(l)
    if (first) {
      const list: Extract<Block, { is: 'list' }> = { is: 'list', ordered: first[2] !== undefined, items: [] }
      for (; i < lines.length; i++) {
        const m = item.exec(lines[i])
        if (!m) break
        list.items.push({ parts: inline(m[4]), line: i, ...(m[3] ? { done: m[3] !== ' ' } : {}) })
      }
      i--
      out.push(list)
      continue
    }
    const quote = /^> ?/.test(l)
    const par = [quote ? l.replace(/^> ?/, '') : l]
    while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#{1,3} |```|\s*[-*•] |\s*\d+[.)] )/.test(lines[i + 1]) && /^> ?/.test(lines[i + 1]) === quote) par.push(lines[++i].replace(/^> ?/, ''))
    out.push({ is: quote ? 'quote' : 'p', parts: inline(par.join('\n')) })
  }
  return out
}

/** Ticks or unticks the checkbox on a line. */
export function check(text: string, line: number): string {
  const lines = text.split('\n')
  lines[line] = lines[line].replace(/\[([ xX])\]/, (_, x) => (x === ' ' ? '[x]' : '[ ]'))
  return lines.join('\n')
}
