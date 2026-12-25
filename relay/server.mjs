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
const KEEP = 60 * 24 * 60 * 60 * 1000

export function start({ port = 8787, data = join(here, 'relay-data'), app = join(here, 'dist'), host } = {}) {
  /** Who is listening, by room. */
  const listening = new Map()

  async function letters(req, res, room, name) {
    // Any page may ask, because there is nothing here to ask for without knowing a room, and nothing readable in it.
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '86400', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    const end = (code, body = '') => res.writeHead(code, headers).end(body)
    if (req.method === 'OPTIONS') return end(204)
    if (!room) return end(200, 'time-it')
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
      const folder = join(data, room)
      for (const name of await readdir(folder).catch(() => [])) {
        const s = await stat(join(folder, name)).catch(() => null)
        if (s && Date.now() - s.mtimeMs > KEEP) await rm(join(folder, name), { force: true })
      }
      if (!(await readdir(folder).catch(() => ['?'])).length) await rm(folder, { recursive: true, force: true })
    }
  }
  void tidy()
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
