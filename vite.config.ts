import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the build works at a domain root and under /<repository>/ on GitHub Pages.
  base: './',
  plugins: [svelte()],
  build: { target: ['safari18', 'chrome130', 'firefox133'] },
  test: { include: ['tests/unit/**/*.test.ts'], env: { TZ: 'Europe/Berlin' } },
})
