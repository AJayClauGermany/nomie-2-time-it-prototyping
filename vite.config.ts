import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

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
        hash.update(name).update(f.type === 'chunk' ? f.code : f.source)
        if (name !== 'index.html') files.push(`./${name}`)
      }
      for (const name of readdirSync('public').sort()) {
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
  plugins: [svelte(), offline()],
  build: { modulePreload: false, target: ['safari18', 'chrome130', 'firefox133'], rolldownOptions: { input: { index: 'index.html' } } },
  test: { include: ['tests/unit/**/*.test.ts'], env: { TZ: 'Europe/Berlin' } },
})
