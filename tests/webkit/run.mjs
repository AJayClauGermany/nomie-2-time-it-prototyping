/**
 * Walks through the built app in WebKitGTK: npm run build && npm run e2e:webkit
 *
 * Playwright's WebKit is a build of its own. This is the one Tauri uses on Linux, straight from the system. Each part
 * gets its own browser, so they run at the same time.
 */
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from '../../relay/server.mjs'
import { code, evil } from '../attack/attack.mjs'
import { launch } from './driver.mjs'

const out = '.artifacts/webkit'
mkdirSync(out, { recursive: true })
const server = await start({ port: 0, data: mkdtempSync(join(tmpdir(), 'time-it-')) })
// Each running browser has something to clean up.
process.setMaxListeners(40)
const url = `http://localhost:${server.port}`
const only = process.argv[2]

/** Runs in the page: finds things by what they are called, the way a person would. */
const helpers = () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const until = async (f, what, ms = 8000) => {
    const end = Date.now() + ms
    for (;;) {
      const v = await f()
      if (v) return v
      if (Date.now() > end) throw new Error(`waited for ${what}. On screen: ${document.body.innerText.slice(0, 400)}`)
      await wait(40)
    }
  }
  const name = (e) => (e.getAttribute('aria-label') ?? e.innerText ?? '').trim()
  const button = (n, inside = document) => until(() => [...inside.querySelectorAll('button, [role=button], a')].find((b) => (n instanceof RegExp ? n.test(name(b)) : name(b) === n) && b.getClientRects().length && !b.disabled), `button ${n}`)
  window.T = {
    wait, until, button,
    press: async (n, inside) => (await button(n, inside)).click(),
    text: (t, ms) => until(() => document.body.innerText.includes(t), `text ${t}`, ms),
    type: async (sel, v) => {
      const e = await until(() => document.querySelector(sel), sel)
      e.focus()
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v)
      if (e.type !== 'number') e.setSelectionRange?.(v.length, v.length)
      e.dispatchEvent(new InputEvent('input', { bubbles: true }))
    },
    go: async (h) => {
      location.hash = h
      await wait(250)
    },
    tile: (n) => until(() => document.querySelector(`article[aria-label="${n}"]`), `tile ${n}`),
    wide: () => document.documentElement.scrollWidth - innerWidth,
    // It once filled the whole screen, only in WebKit.
    message: () => document.querySelector('.toast')?.offsetHeight ?? 0,
  }
}

const parts = {
  async 'a night, and what is left after a reload'(s) {
    await s.run(async () => {
      await T.press('Start', await T.tile('Sleep'))
      await T.until(T.message, 'the message')
      if (T.message() > 90) throw new Error(`the message is ${T.message()} px high`)
    })
    await s.go(`${url}/?again#/now`)
    await s.ready()
    await s.run(async () => {
      await T.press('Stop', await T.tile('Sleep'))
      const bar = await T.until(() => document.querySelector('dialog[open] [role=slider]'), 'the question')
      bar.focus()
      bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }))
      await T.press('Save', document.querySelector('dialog[open]'))
      await T.text('Rested 5')
    })
  },
  async 'every screen, with a month of data'(s) {
    await s.run(async () => {
      await T.go('#/lab/time')
      await T.press('30 days')
      await T.text('30 days made up')
    })
    for (const p of ['now', 'days', 'insights', 'theme', 'more/devices', 'more/data', 'more/plugins', 'more/assistants', 'more/settings', 'lab', 'lab/controls', 'lab/device']) {
      const wide = await s.run(async (p) => {
        await T.go(`#/${p}`)
        await T.until(() => document.querySelector('h1'), 'a heading')
        await T.wait(p === 'lab/device' ? 2500 : 500)
        return T.wide()
      }, p)
      if (wide > 0) throw new Error(`${p} is ${wide} px too wide`)
      writeFileSync(`${out}/${p.replace('/', '-')}.png`, Buffer.from(await s.shot(), 'base64'))
    }
    return s.run(() => [...document.querySelectorAll('.probe')].map((p) => p.innerText.split('\n').slice(0, 2).join(' ')).filter((t) => t.startsWith('✕')).map((t) => t.slice(2)).join(', '))
  },
  async 'writing, with values found in words'(s) {
    await s.run(async () => {
      await T.go('#/lab/time')
      await T.press('3 days')
      await T.text('3 days made up')
    })
    await s.go(`${url}/?x=said.while#/now`)
    await s.ready()
    await s.run(async () => {
      await T.type('textarea', 'Two coffees, slept 7 hours')
      await T.press(/Coffee 2/)
      await T.press('Save')
      await T.text('Coffee 2')
      await T.type('textarea', 'Tired #mood')
      const face = await T.until(() => document.querySelector('.under [role=radio][aria-label="2"]'), 'faces under the word')
      face.click()
      await T.until(() => document.querySelector('textarea').value === 'Tired #mood(2)', 'the value')
    })
  },
  async 'talk first, sorted afterwards, with models if there are any'(s) {
    const models = existsSync('dist/models/manifest.json')
    if (!models && process.env.CI) throw new Error('built without models')
    if (models) await s.run(async () => {
      await T.type('textarea', '#sweets')
      await T.press(/New: sweets/)
      await T.type('textarea', '')
      await T.go('#/more/sorting')
      for (const name of ['Related words', 'Words in a sentence']) {
        const g = await T.until(() => document.querySelector(`[role=group][aria-label="${name}"]`), name)
        await T.press('Get', g)
        await T.until(() => [...g.querySelectorAll('button')].some((b) => b.innerText === 'Remove'), `${name} to arrive`, 20000)
      }
      await T.go('#/now')
    })
    await s.run(async (models) => {
      await T.type('textarea', 'Slept seven hours. Way too much candy at three')
      await T.press('Save')
      const look = await T.until(() => [...document.querySelectorAll('.toast button')].find((b) => b.innerText === 'Look over'), 'it to be sorted', 20000)
      look.click()
      const d = await T.until(() => document.querySelector('dialog[open]'), 'the dialog')
      await T.until(() => d.innerText.includes('7 h'), 'the sleep')
      if (models) await T.press('Yes', await T.until(() => d.querySelector('[aria-label="Is it Sweets?"]'), 'the question'))
      await T.wait(400)
    }, models)
    writeFileSync(`${out}/said.png`, Buffer.from(await s.shot(), 'base64'))
    if (models) return s.run(async () => {
      await T.press('Looks right')
      await T.go('#/more/sorting')
      return (await T.until(() => [...document.querySelectorAll('[role=status]')].find((x) => x.innerText.includes('last time')), 'how long it took')).innerText
    })
  },
  async 'every way to lay out Now'(s) {
    await s.run(async () => {
      await T.go('#/lab/time')
      await T.press('3 days')
      await T.text('3 days made up')
    })
    for (const x of ['now.focus', 'now.list', 'face.rings', 'face.laps', 'lap.half', 'stop.inline', 'form.sentence', 'form.steps', 'day.ribbon', 'day.column']) {
      await s.go(`${url}/?x=${x}#/${x.startsWith('day') ? 'days' : 'now'}`)
      await s.ready()
      const wide = await s.run(async (days) => {
        if (!days) await T.press(/^(Start|Lap)$/, await T.tile('Workout'))
        await T.wait(300)
        return T.wide()
      }, x.startsWith('day'))
      if (wide > 0) throw new Error(`${x} is ${wide} px too wide`)
      writeFileSync(`${out}/x-${x}.png`, Buffer.from(await s.shot(), 'base64'))
    }
  },
  async 'a dialog on a large window, closed by going back'(_, browser) {
    const w = await browser({ width: 1100, height: 760 })
    try {
      await w.go(url)
      await w.ready()
      const [height, center] = await w.run(async () => {
        await T.go('#/more')
        await T.go('#/now')
        await T.press(/^Add$/)
        const d = await T.until(() => document.querySelector('dialog[open]'), 'the dialog')
        await T.wait(400)
        const r = d.getBoundingClientRect()
        const inside = d.querySelector('.in').getBoundingClientRect()
        return [r.height - Math.min(inside.height, 820, innerHeight * 0.88), (r.top + r.bottom) / 2 - innerHeight / 2]
      })
      writeFileSync(`${out}/dialog.png`, Buffer.from(await w.shot(), 'base64'))
      if (Math.abs(height) > 3 || Math.abs(center) > 3) throw new Error(`${height} px taller than what is in it, ${center} px off the middle`)
      await w.run(async () => {
        history.back()
        await T.until(() => !document.querySelector('dialog[open]'), 'it to close')
      })
    } finally {
      await w.close()
    }
  },
  async 'something of your own'(s) {
    await s.run(async () => {
      await T.press(/^Add$/)
      await T.press(/Stopwatch/)
      await T.wait(600)
      await T.type('dialog[open] input', 'Reading')
      await T.press('Add Reading')
      await T.until(() => document.querySelector('dialog[open] input[aria-label=Name]')?.value === 'Reading', 'its settings')
      document.querySelector('dialog[open] [aria-label=Close]').click()
      await T.press('Start', await T.tile('Reading'))
    })
  },
  async 'a countdown, past zero and on to the break'(s) {
    await s.run(async () => {
      await T.press(/^Add$/)
      await T.press(/Focus and breaks/)
      const round = await T.tile('Focus round')
      await T.type('article[aria-label="Focus round"] input', '0.1')
      await T.press(/Start 0.1/, round)
      const alert = await T.until(() => document.querySelector('[role=alertdialog]'), 'the alert', 9000)
      if (!alert.textContent.includes('6 s are up')) throw new Error(alert.textContent)
      await T.press(/Start break/, alert)
      await T.until(async () => (await T.tile('Break')).querySelector('[role=timer]')?.textContent.trim().startsWith('4:5'), 'the break')
    })
  },
  async 'twenty thousand logs from Nomie, tried and kept'(s) {
    const took = await s.run(async () => {
      const day = Date.parse('2026-05-01T06:00:00Z')
      const logs = Array.from({ length: 20_000 }, (_, i) => {
        const at = new Date(day - Math.floor(i / 8) * 86_400_000 + (i % 8) * 3_600_000).toISOString()
        return { _id: `l${i}`, end: at, offset: -120, note: ['#sleep(27913.4)', '#work_start', '#coffee', 'Lunch with @ada', '#coffee', '#work_end', '#read(35)', '#survey #mood(7)  #sleep(1)'][i % 8] }
      })
      const t = (tag, type, more) => ({ tag, type, label: tag, emoji: '⭐', ...more })
      const trackers = { sleep: t('sleep', 'timer'), mood: t('mood', 'range', { min: 1, max: 10 }), read: t('read', 'value', { uom: 'min' }), survey: t('survey', 'note', { note: '#mood #sleep' }) }
      await T.go('#/more/nomie')
      const input = await T.until(() => document.querySelector('input[type=file]'), 'the file input')
      const d = new DataTransfer()
      d.items.add(new File([JSON.stringify({ version: '6.1', files: { 'data/books/2026-05-0': logs, 'trackers.json': trackers } })], 'n6.1.json', { type: 'application/json' }))
      input.files = d.files
      const began = Date.now()
      input.dispatchEvent(new Event('change', { bubbles: true }))
      const go = await T.button('Try it with a copy')
      const read = Date.now() - began
      setTimeout(() => go.click(), 50)
      return read
    })
    const began = Date.now()
    /** Until the page was loaded again and shows this. The one before may show it too for a moment, but that one still has the helpers. */
    const shows = async (text) => {
      for (let i = 0; i < 80; i++) {
        await new Promise((r) => setTimeout(r, 100))
        if (await s.run((t) => !window.T && document.body.innerText.includes(t), text).catch(() => false)) return s.ready()
      }
      throw new Error(`waited for ${text}`)
    }
    await shows('This is a trial')
    const copied = Date.now() - began
    writeFileSync(`${out}/nomie.png`, Buffer.from(await s.shot(), 'base64'))
    await s.run(async () => {
      await T.text('20,000 logs became')
      await T.text('It does.')
      const keep = await T.button('Keep it')
      setTimeout(() => keep.click(), 50)
    })
    await shows('Today so far')
    const tap = await s.run(async () => {
      const start = await T.button('Start', await T.tile('Work'))
      const began = performance.now()
      start.click()
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
      const ms = Math.round(performance.now() - began)
      await T.button('Stop', await T.tile('Work'))
      return ms
    })
    await s.go(url)
    const opening = Date.now()
    await s.ready()
    await s.run(async () => T.button('Stop', await T.tile('Work')))
    return `read ${took} ms, copied ${copied} ms, tap ${tap} ms, opened ${Date.now() - opening} ms`
  },
  async 'offline'(s) {
    await s.run(() => navigator.serviceWorker.ready.then(() => T.wait(500)))
    const files = await s.run(async () => (await (await caches.open((await caches.keys())[0])).keys()).length)
    // This WebDriver cannot cut the connection. A second server that is gone afterwards does the same.
    const other = await start({ port: 0, data: '/nonexistent' })
    await s.go(`http://localhost:${other.port}/`)
    await s.ready()
    await s.run(() => navigator.serviceWorker.ready.then(() => T.wait(800)))
    other.stop()
    await s.go(`http://localhost:${other.port}/#/now`)
    await s.ready()
    await s.run(async () => T.press('Start', await T.tile('Sleep')))
    return `${files} files kept`
  },
  async 'two devices over a relay'(s, browser) {
    const t = await browser()
    try {
      const link = await s.run(async () => {
        let copied = ''
        navigator.clipboard.writeText = async (x) => void (copied = x)
        await T.go('#/more/devices')
        await T.press(/^Over your own relay/)
        await T.press('Use this relay')
        await T.press('Copy instead')
        return T.until(() => copied, 'the code')
      })
      await t.go(link)
      await t.ready()
      await t.run(async () => {
        await T.press('Yes, connect')
        await T.text('Connected with')
        await T.go('#/now')
        await T.press('Start', await T.tile('Sleep'))
      })
      await s.run(async () => {
        await T.go('#/now')
        await T.button('Stop', await T.tile('Sleep'))
      })
    } finally {
      await t.close()
    }
  },
  async 'plugins, WebAssembly included'(s) {
    return s.run(async () => {
      await T.go('#/lab/time')
      await T.press('30 days')
      await T.text('30 days made up')
      await T.go('#/more/plugins')
      for (const n of ['Coffee still in you', 'Regularity, in WebAssembly', 'Moon (draws itself)']) {
        await T.press(n)
        await T.press('Add it')
        await T.wait(300)
      }
      await T.text('cups left when you go to bed')
      await T.text('usual distance from your average bedtime')
    })
  },
  ...Object.fromEntries(['logic', 'view'].map((kind) => [`a hostile plugin (${kind})`, async (s) => {
    const e = await evil()
    try {
      await s.run(async (src, kind) => {
        await T.go('#/more/plugins')
        await T.type('main textarea', src)
        await T.press('Add it')
        // What a page of its own shows cannot be read from here, so that one gets a fixed time.
        if (kind === 'logic') await T.until(() => document.querySelector('[aria-label=Attack]')?.innerText.includes('{"'), 'the result', 12000)
        await T.wait(kind === 'logic' ? 1500 : 7000)
      }, code(kind, e), kind)
      const seen = kind === 'logic' ? await s.run(() => JSON.parse([...document.querySelectorAll('[aria-label=Attack] p')].map((p) => p.textContent).find((t) => t.startsWith('{')) ?? 'null')) : null
      if (kind === 'logic' && (!seen || Object.values(seen).some((v) => /^ran: (?!no answer)/.test(v)))) throw new Error(JSON.stringify(seen))
      if (e.hits.length) throw new Error(`got out: ${e.hits.join(', ')}`)
      return 'nothing got out'
    } finally {
      e.stop()
    }
  }])),
}

let failed = 0
const names = Object.keys(parts).filter((n) => !only || n.includes(only))
// Different for each run, so that two of them do not end each other's browsers.
let port = 4500 + ((process.pid * 16) % 20000)
// Four at a time, as many as a small machine has room for.
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let n; (n = names.shift()); ) {
    const began = Date.now()
    const drivers = []
    const browser = async (size = {}) => {
      const d = await launch({ port: port++, ...size })
      drivers.push(d)
      const s = await d.session()
      s.ready = async () => {
        await s.run(helpers)
        await s.run(() => T.until(() => document.querySelector('h1, article, .night'), 'the app'))
      }
      return s
    }
    try {
      const s = await browser()
      await s.go(url)
      await s.ready()
      const said = await parts[n](s, browser)
      console.log(`✓ ${n} (${((Date.now() - began) / 1000).toFixed(1)} s)${said ? `\n    ${said}` : ''}`)
      await s.close()
    } catch (e) {
      failed++
      console.log(`✘ ${n}\n    ${String(e.message ?? e).slice(0, 900)}`)
    }
    for (const d of drivers) d.stop()
  }
}))
server.stop()
process.exit(failed ? 1 : 0)
