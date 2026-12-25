/** A QR code writer: bytes, error correction L, up to version 25 (1,273 bytes). Checked against a reader in the tests. */
const EC = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26]
const BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12]

function raw(v: number) {
  let n = (16 * v + 128) * v + 64
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2
    n -= (25 * a - 10) * a - 55
    if (v >= 7) n -= 36
  }
  return n
}
const room = (v: number) => (raw(v) >> 3) - EC[v] * BLOCKS[v]

function mul(x: number, y: number) {
  let z = 0
  for (let i = 7; i >= 0; i--) z = ((z << 1) ^ ((z >>> 7) * 0x11d)) ^ (((y >>> i) & 1) * x)
  return z
}
function generator(n: number) {
  const g = new Array<number>(n).fill(0)
  g[n - 1] = 1
  let root = 1
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) g[j] = mul(g[j], root) ^ (g[j + 1] ?? 0)
    root = mul(root, 2)
  }
  return g
}
function remainder(data: number[], g: number[]) {
  const out = g.map(() => 0)
  for (const b of data) {
    const f = b ^ out.shift()!
    out.push(0)
    g.forEach((c, i) => (out[i] ^= mul(c, f)))
  }
  return out
}

/** Rows of modules, true for dark. */
export function qr(data: Uint8Array): boolean[][] {
  let v = 1
  while (v <= 25 && 4 + (v < 10 ? 8 : 16) + data.length * 8 > room(v) * 8) v++
  if (v > 25) throw new RangeError('Too much for one QR code.')
  const bits: number[] = []
  const put = (n: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((n >>> i) & 1)
  }
  put(4, 4)
  put(data.length, v < 10 ? 8 : 16)
  for (const b of data) put(b, 8)
  put(0, Math.min(4, room(v) * 8 - bits.length))
  while (bits.length % 8) bits.push(0)
  const words: number[] = []
  for (let i = 0; i < bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))
  for (let p = 0xec; words.length < room(v); p ^= 0xec ^ 0x11) words.push(p)

  // Split into blocks, add error correction, interleave.
  const total = raw(v) >> 3
  const n = BLOCKS[v]
  const short = n - (total % n)
  const len = Math.floor(total / n)
  const g = generator(EC[v])
  const blocks: number[][] = []
  for (let i = 0, k = 0; i < n; i++) {
    const part = words.slice(k, k + len - EC[v] + (i < short ? 0 : 1))
    k += part.length
    const ec = remainder(part, g)
    if (i < short) part.push(-1)
    blocks.push([...part, ...ec])
  }
  const stream = blocks[0].flatMap((_, i) => blocks.map((b) => b[i])).filter((x) => x >= 0)

  const size = v * 4 + 17
  const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const set = (x: number, y: number, on: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    m[y][x] = on
    fixed[y][x] = true
  }
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0)
    set(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy))
      set(cx + dx, cy + dy, d !== 2 && d !== 4)
    }
  }
  if (v > 1) {
    const count = Math.floor(v / 7) + 2
    const step = Math.ceil((size - 13) / (count * 2 - 2)) * 2
    const at = [6]
    for (let p = size - 7; at.length < count; p -= step) at.splice(1, 0, p)
    at.forEach((x, i) => at.forEach((y, j) => {
      if ((i === 0 && (j === 0 || j === count - 1)) || (i === count - 1 && j === 0)) return
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }))
  }
  const format = (mask: number) => {
    const d = (1 << 3) | mask
    let r = d
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
    const f = ((d << 10) | r) ^ 0x5412
    const bit = (i: number) => ((f >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6))
    set(8, 8, bit(7))
    set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }
  format(0)
  if (v >= 7) {
    let r = v
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25)
    const f = (v << 12) | r
    for (let i = 0; i < 18; i++) {
      const on = ((f >>> i) & 1) === 1
      set(size - 11 + (i % 3), Math.floor(i / 3), on)
      set(Math.floor(i / 3), size - 11 + (i % 3), on)
    }
  }
  let k = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let i = 0; i < size; i++) for (let j = 0; j < 2; j++) {
      const x = right - j
      const y = ((right + 1) & 2) === 0 ? size - 1 - i : i
      if (fixed[y][x] || k >= stream.length * 8) continue
      m[y][x] = ((stream[k >> 3] >>> (7 - (k & 7))) & 1) === 1
      k++
    }
  }
  const masks: ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ]
  const flip = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && masks[mask](x, y)) m[y][x] = !m[y][x]
  }
  let best = 0
  let least = Infinity
  for (let i = 0; i < 8; i++) {
    flip(i)
    format(i)
    const p = penalty(m)
    if (p < least) {
      least = p
      best = i
    }
    flip(i)
  }
  flip(best)
  format(best)
  return m
}

function penalty(m: boolean[][]) {
  const n = m.length
  let p = 0
  let dark = 0
  const line = (at: (i: number) => boolean) => {
    let run = 1
    for (let i = 1; i <= n; i++) {
      if (i < n && at(i) === at(i - 1)) run++
      else {
        if (run >= 5) p += run - 2
        run = 1
      }
    }
    for (let i = 0; i + 10 < n; i++) {
      const s = Array.from({ length: 11 }, (_, k) => (at(i + k) ? 1 : 0)).join('')
      if (s === '10111010000' || s === '00001011101') p += 40
    }
  }
  for (let y = 0; y < n; y++) {
    line((i) => m[y][i])
    line((i) => m[i][y])
    for (let x = 0; x < n; x++) {
      if (m[y][x]) dark++
      if (x + 1 < n && y + 1 < n && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3
    }
  }
  return p + Math.floor(Math.abs((dark / (n * n)) * 20 - 10)) * 10
}

/** One path for an <svg>, with the quiet edge included. */
export function qrPath(text: string): { d: string; size: number } {
  const m = qr(new TextEncoder().encode(text))
  let d = ''
  m.forEach((row, y) => row.forEach((on, x) => {
    if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`
  }))
  return { d, size: m.length + 8 }
}
