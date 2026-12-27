import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['tests/bench/**/*.test.ts'], env: { TZ: 'Europe/Berlin' }, testTimeout: 300_000 } })
