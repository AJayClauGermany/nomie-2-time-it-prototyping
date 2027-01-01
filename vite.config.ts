import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { wanted, wrap } from './scripts/texts.mjs'

const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex')
/** The models of `npm run models`, if someone ran it. They are far too large for the repository. */
function models() {
  if (!existsSync('public/models/manifest.json')) return null
  const runtime = readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')
  return { ...JSON.parse(readFileSync('public/models/manifest.json', 'utf8')), 'runtime.wasm': { bytes: runtime.length, sha256: sha(runtime) } }
}

/** Puts a lookup around every text that people read, if it is in the lists. See `src/lang/lang.ts`. */
function languages(): Plugin {
  const known = new Set(Object.keys(JSON.parse(readFileSync('src/lang/de.json', 'utf8'))))
  const lang = resolve('src/lang/lang.ts')
  return {
    name: 'languages',
    enforce: 'pre',
    transform(code, id) {
      if (!wanted(id)) return
      const out = wrap(code, id, known, relative(dirname(id), lang).replace(/^(?!\.)/, './'))
      return out === null ? undefined : { code: out, map: null }
    },
  }
}

/** Writes the service worker with a list of everything it has to keep. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    // The first script of the plugin sandbox is the only one in the app that is not a file. The policy names it by hash.
    transformIndexHtml: (html) => html.replace('__BOOT__', createHash('sha256').update(readFileSync('src/platform/boot.js')).digest('base64')),
    generateBundle(_, bundle) {
      const hash = createHash('sha256')
      const files = ['./']
      for (const [name, f] of Object.entries(bundle).sort()) {
        // What runs the models is 15 MB, and most people will never need it. It is fetched with them.
        if (name.endsWith('.wasm')) continue
        hash.update(name).update(f.type === 'chunk' ? f.code : f.source)
        if (name !== 'index.html') files.push(`./${name}`)
      }
      for (const name of readdirSync('public').sort()) {
        if (name === 'models') continue
        hash.update(name).update(readFileSync(`public/${name}`))
        files.push(`./${name}`)
      }
      const source = readFileSync('src/sw.js', 'utf8').replace('self.__FILES__', JSON.stringify(files)).replace('self.__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 10)))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  // Relative, so the same build works at the root of a server and in a folder on GitHub Pages.
  base: './',
  // The tests of single parts read the source as it is.
  plugins: [...(process.env.VITEST ? [] : [languages()]), svelte(), offline()],
  define: { __MODELS__: JSON.stringify(models()) },
  worker: { format: 'es' },
  build: { modulePreload: false, target: ['safari18', 'chrome130', 'firefox133'], rolldownOptions: { input: { index: 'index.html' } } },
  test: { include: ['tests/unit/**/*.test.ts'], env: { TZ: 'Europe/Berlin' } },
})
