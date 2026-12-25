#!/usr/bin/env node
/**
 * Your own Time It: serves the app, and a letter box your devices leave sealed letters in for each other.
 *
 *   node relay/server.mjs            http://localhost:8787
 *   PORT=80 DATA=/srv/time-it APP=dist node relay/server.mjs
 *
 * It needs nothing but Node. It cannot read what it stores: letters are encrypted with a key that only passes from
 * screen to camera. What it does see is when a device leaves one, and how large it is.
 *
 * It is also an alarm clock: a device can leave a notification for itself, sealed and signed, that is to be posted at
 * a certain time. A web app that is closed cannot do that by itself. The relay learns when, not what.
 *
 * Browsers only allow encryption, microphone and offline use over HTTPS or on localhost, so put it behind something
 * that has a certificate, such as `tailscale serve 8787` or Caddy.
 */
import { createReadStream } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('..', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.json': 'application/json' }
const LARGEST = 64 * 1024 * 1024
const MOST_ROOMS = 200
const MOST_LETTERS = 2000
/** The only places it posts to: those that browsers get their notifications from. */
const POST = /^(fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/
const MOST_WAKES = 5000
const LONGEST_WAIT = 25 * 60 * 60 * 1000
const KEEP = 60 * 24 * 60 * 60 * 1000

export function start({ port = 8787, data = join(here, 'relay-data'), app = join(here, 'dist'), host, mayPost = (url) => url.protocol === 'https:' && !url.port && POST.test(url.hostname) } = {}) {
  /** Who is listening, by room. */
  const listening = new Map()

  /** What is to be posted, by a name only its device knows. */
  const wakes = new Map()
  const wakeFile = (name) => join(data, '.wake', name)
  function forget(name) {
    const w = wakes.get(name)
    if (!w) return
    clearTimeout(w.timer)
    wakes.delete(name)
  }
  function plan(name, w) {
    forget(name)
    const timer = setTimeout(() => void post(name, w), Math.max(0, w.at - Date.now()))
    timer.unref()
    wakes.set(name, { ...w, timer })
  }
  async function post(name, w, again = true) {
    try {
      const r = await fetch(w.endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), body: Buffer.from(w.body, 'base64url'),
        // Two minutes late is no use to anyone who waits for their tea.
        headers: { Authorization: w.authorization, TTL: '120', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' },
      })
      if (r.status >= 500) throw new Error(String(r.status))
      if (!r.ok) console.error(`A notification was refused with ${r.status}: ${(await r.text()).slice(0, 200)}`)
    } catch (e) {
      if (again && wakes.get(name)?.at === w.at) return void setTimeout(() => void post(name, w, false), 3000).unref()
      console.error(`A notification could not be delivered: ${e.message}`)
    }
    if (wakes.get(name)?.at !== w.at) return
    forget(name)
    await rm(wakeFile(name), { force: true })
  }
  // A restart in between must not lose any.
  async function recall() {
    for (const name of await readdir(join(data, '.wake')).catch(() => [])) {
      const w = await readFile(wakeFile(name), 'utf8').then(JSON.parse).catch(() => null)
      if (w && Date.now() - w.at < 120_000) plan(name, w)
      else await rm(wakeFile(name), { force: true })
    }
  }

  async function wake(req, end, name) {
    if (!name && req.method === 'GET') return end(200, 'time-it')
    if (!/^[\w-]{22}$/.test(name ?? '')) return end(400)
    if (req.method === 'DELETE') {
      forget(name)
      await rm(wakeFile(name), { force: true })
      return end(204)
    }
    if (req.method !== 'PUT') return end(405)
    let text = ''
    for await (const part of req) if ((text += part).length > 8000) return end(413)
    let w
    try {
      const { wait, endpoint, authorization, body } = JSON.parse(text)
      const fine = Number.isFinite(wait) && wait >= 0 && wait <= LONGEST_WAIT && mayPost(new URL(endpoint)) && /^vapid [\w\-.=, ]+$/.test(authorization) && /^[\w-]+$/.test(body)
      // The time to wait instead of the time, because the clocks of the two may differ.
      if (fine) w = { at: Date.now() + wait, endpoint, authorization, body }
    } catch {
      // Answered below.
    }
    if (!w) return end(400)
    if (!wakes.has(name) && wakes.size >= MOST_WAKES) return end(507)
    plan(name, w)
    await mkdir(join(data, '.wake'), { recursive: true })
    await writeFile(wakeFile(name), JSON.stringify(w))
    // Taken back, or already posted, while it was being written.
    if (wakes.get(name)?.at !== w.at) await rm(wakeFile(name), { force: true })
    end(204)
  }

  async function letters(req, res, room, name) {
    // Any page may ask, because there is nothing here to ask for without knowing a room, and nothing readable in it.
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '86400', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    const end = (code, body = '') => res.writeHead(code, headers).end(body)
    if (req.method === 'OPTIONS') return end(204)
    if (!room) return end(200, 'time-it')
    if (room === 'wake') return wake(req, end, name)
    if (!/^[\w-]{22}$/.test(room) || (name && !/^[\w-]{1,64}$/.test(name))) return end(400)
    const folder = join(data, room)
    if (!name) {
      if (req.method !== 'GET') return end(405)
      res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
      res.write(': hello\n\n')
      const all = listening.get(room) ?? new Set()
      listening.set(room, all.add(res))
      const beat = setInterval(() => res.write(': still here\n\n'), 25_000)
      req.on('close', () => {
        clearInterval(beat)
        all.delete(res)
        if (!all.size) listening.delete(room)
      })
      return
    }
    const file = join(folder, name)
    if (req.method === 'GET') {
      const s = await stat(file).catch(() => null)
      // 204 rather than 404: an empty letter box is normal, and browsers log every 404 as an error.
      if (!s) return end(204)
      res.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': s.size })
      return createReadStream(file).pipe(res)
    }
    if (req.method === 'DELETE') {
      await rm(file, { force: true })
      return end(204)
    }
    if (req.method !== 'PUT') return end(405)
    const parts = []
    let size = 0
    for await (const part of req) {
      if ((size += part.length) > LARGEST) return end(413)
      parts.push(part)
    }
    if (!(await stat(folder).catch(() => null))) {
      if ((await readdir(data).catch(() => [])).length >= MOST_ROOMS) return end(507)
      await mkdir(folder, { recursive: true })
    } else if ((await readdir(folder)).length >= MOST_LETTERS) return end(507)
    const draft = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}`
    await writeFile(draft, Buffer.concat(parts))
    await rename(draft, file)
    end(204)
    for (const other of listening.get(room) ?? []) other.write(`data: ${name}\n\n`)
  }

  async function files(req, res, path) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
    const root = resolve(app)
    const file = resolve(root, `.${normalize(`/${path === '/' ? 'index.html' : path}`)}`)
    if (!file.startsWith(root + sep)) return res.writeHead(404).end()
    try {
      let body = await readFile(file)
      // Tells the app that it has a letter box right here.
      if (file.endsWith('index.html')) body = Buffer.from(body.toString().replace('<head>', '<head>\n    <meta name="relay" content="here" />'))
      res.writeHead(200, {
        'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "frame-ancestors 'self'", 'Cache-Control': path.includes('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
      }).end(body)
    } catch {
      res.writeHead(404).end('Not here. Has the app been built? npm run build')
    }
  }

  async function tidy() {
    for (const room of await readdir(data).catch(() => [])) {
      if (room === '.wake') continue
      const folder = join(data, room)
      for (const name of await readdir(folder).catch(() => [])) {
        const s = await stat(join(folder, name)).catch(() => null)
        if (s && Date.now() - s.mtimeMs > KEEP) await rm(join(folder, name), { force: true })
      }
      if (!(await readdir(folder).catch(() => ['?'])).length) await rm(folder, { recursive: true, force: true })
    }
  }
  void tidy()
  void recall()
  const daily = setInterval(tidy, 24 * 60 * 60 * 1000)

  const server = createServer((req, res) => {
    let path
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    } catch {
      return res.writeHead(400).end()
    }
    const m = /^\/relay(?:\/([^/]*))?(?:\/([^/]*))?$/.exec(path)
    void (m ? letters(req, res, m[1], m[2]) : files(req, res, path)).catch((e) => {
      console.error(e)
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })
  return new Promise((ok) =>
    server.listen(port, host, () =>
      ok({
        port: server.address().port,
        stop: () => {
          clearInterval(daily)
          for (const name of [...wakes.keys()]) forget(name)
          server.closeAllConnections()
          server.close()
        },
      }),
    ),
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port } = await start({ port: Number(process.env.PORT ?? 8787), data: process.env.DATA, app: process.env.APP, host: process.env.HOST })
  console.log(`Time It is at http://localhost:${port}`)
}
