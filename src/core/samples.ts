/** Plugins to start from. Each is what someone would paste. */
export const samples: { name: string; code: string }[] = [
  {
    name: 'Coffee still in you',
    code: `/* {
  "name": "Coffee still in you",
  "about": "How much of today's coffee is left at bedtime, if half of it is gone after five hours.",
  "reads": ["coffee", "sleep"]
} */
plugin({
  async view() {
    const cups = await ask('daily_totals', { tag: 'coffee', days: 14 })
    const nights = await ask('time_spans', { tag: 'sleep', days: 14 })
    const items = nights.map((n) => {
      const cupsThatDay = cups[n.day] ?? 0
      const [h, m] = n.start.split(':').map(Number)
      const bed = (h < 12 ? h + 24 : h) + m / 60
      return { label: n.day.slice(8), value: Math.round(cupsThatDay * 0.5 ** ((bed - 13) / 5) * 100) / 100 }
    })
    const mean = items.reduce((a, i) => a + i.value, 0) / (items.length || 1)
    return [
      { type: 'number', value: mean.toFixed(1), label: 'cups left when you go to bed, on average' },
      { type: 'bars', label: 'Cups left at bedtime', items },
      { type: 'text', dim: true, text: 'Takes 13:00 as the time of an average cup. A rough guess, not medicine.' },
    ]
  },
})
`,
  },
  {
    name: 'Sleep debt',
    code: `/* {
  "name": "Sleep debt",
  "about": "Hours you are short of what you say you need, over a week. Can log how rested you feel.",
  "reads": ["sleep"],
  "writes": ["rested"]
} */
let need = 8
plugin({
  async view() {
    const days = Object.entries(await ask('daily_totals', { tag: 'sleep', days: 7 }))
    const debt = days.reduce((a, [, h]) => a + need - h, 0)
    return [
      { type: 'number', value: (debt > 0 ? debt : 0).toFixed(1) + ' h', label: 'short, over ' + days.length + ' nights' },
      { type: 'bars', label: 'Hours slept', unit: 'h', items: days.map(([d, h]) => ({ label: d.slice(8), value: h })) },
      { type: 'input', id: 'need', kind: 'number', label: 'Hours you need', value: String(need) },
      { type: 'button', id: 'set', label: 'Work it out' },
      { type: 'button', id: 'fine', label: 'I feel fine: rested 4' },
    ]
  },
  async act({ id, values }) {
    if (id === 'set') need = Number(values.need) || need
    if (id === 'fine') await ask('add_note', { text: '#rested(4)' })
    return this.view()
  },
})
`,
  },
  {
    name: 'Regularity, in WebAssembly',
    code: `/* {
  "name": "Regularity, in WebAssembly",
  "about": "How much bedtimes differ. The sum is done in WebAssembly, which could be written in Rust.",
  "reads": ["sleep"]
} */
// (module (memory (export "memory") 1) (func (export "mean") (param $n i32) (result f64) …))
// Averages $n numbers of 8 bytes each from the start of its memory. It can reach nothing but that memory.
const bytes = Uint8Array.from(atob('AGFzbQEAAAABBgFgAX8BfAMCAQAFAwEAAQcRAgZtZW1vcnkCAARtZWFuAAAKNgE0AgF/AXwCQANAIAEgAE8NASACIAFBA3QrAwCgIQIgAUEBaiEBDAALCyACIABBASAAG7ijCw=='), (c) => c.charCodeAt(0))
plugin({
  async view() {
    const { instance } = await WebAssembly.instantiate(bytes)
    const { memory, mean } = instance.exports
    const average = (list) => (new Float64Array(memory.buffer).set(list), mean(list.length))
    const beds = (await ask('time_spans', { tag: 'sleep', days: 28 })).map((s) => {
      const [h, m] = s.start.split(':').map(Number)
      return (h < 12 ? h + 24 : h) * 60 + m
    })
    if (beds.length < 3) return ['Needs three nights.']
    const middle = average(beds)
    const off = average(beds.map((b) => Math.abs(b - middle)))
    return [{ type: 'number', value: Math.round(off) + ' min', label: 'usual distance from your average bedtime' }]
  },
})
`,
  },
  {
    name: 'Three good things',
    code: `/* {
  "name": "Three good things",
  "about": "Asks for them from where you write, finds the earlier ones, and counts along when you write Good: yourself.",
  "menu": "Three good things",
  "notes": true,
  "on": ["note"]
} */
plugin({
  async view() {
    const count = (await ask('kept', { key: 'count' })) ?? 0
    const last = await ask('search_notes', { text: 'good:', days: 365 }).catch(() => [])
    return [
      ...['First', 'Second', 'Third'].map((label) => ({ type: 'input', id: label, label, kind: 'text' })),
      { type: 'button', id: 'write', label: 'Write them down' },
      { type: 'number', value: String(count), label: 'good things so far' },
      ...last.slice(0, 3).map((n) => ({ type: 'text', dim: true, text: n.day + ': ' + n.text.replace(/good: */gi, '') })),
    ]
  },
  async act({ values }) {
    const list = Object.values(values).map((x) => x.trim()).filter(Boolean)
    if (list.length) await ask('fill', { text: list.map((x) => 'Good: ' + x).join('\\n') })
    return this.view()
  },
  async note({ text }) {
    const found = text.match(/good:/gi)
    if (!found) return []
    const count = ((await ask('kept', { key: 'count' })) ?? 0) + found.length
    await ask('keep', { key: 'count', value: count })
    return [count + ' good things so far']
  },
})
`,
  },
  {
    name: 'Moon (draws itself)',
    code: `/* {
  "name": "Moon (draws itself)",
  "about": "The other kind of plugin: it gets a frame and draws whatever it likes. Freer, and harder to keep in.",
  "kind": "view",
  "reads": ["sleep"]
} */
const c = document.createElement('canvas')
c.width = 640; c.height = 200; c.style.width = '100%'
document.getElementById('root').append(c)
const g = c.getContext('2d')
ask('daily_totals', { tag: 'sleep', days: 14 }).then((days) => {
  g.fillStyle = '#14142b'; g.fillRect(0, 0, 640, 200)
  Object.values(days).forEach((h, i) => {
    g.fillStyle = 'hsl(48 90% ' + (30 + h * 5) + '%)'
    g.beginPath(); g.arc(28 + i * 45, 100 - Math.sin(i) * 30, Math.max(2, h * 2), 0, 7); g.fill()
  })
})
`,
  },
]
