/**
 * A tiny WebDriver client for WebKitGTK, the engine behind Tauri on Linux and the closest thing to Safari that
 * runs in CI. Needs `webkit2gtk-driver` (or `webkitgtk-webdriver`) and, without a display, `xvfb`.
 */
import { spawn } from 'node:child_process'
import { globSync } from 'node:fs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

export async function launch({ port = 4460, width = 420, height = 860 } = {}) {
  const env = { ...process.env, WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', WEBKIT_DISABLE_COMPOSITING_MODE: '1' }
  const headless = !process.env.DISPLAY
  const args = headless ? ['-a', '-s', '-screen 0 1600x1200x24', 'WebKitWebDriver', `--port=${port}`] : [`--port=${port}`]
  const driver = spawn(headless ? 'xvfb-run' : 'WebKitWebDriver', args, { env, stdio: 'ignore', detached: true })
  const stop = () => {
    try {
      process.kill(-driver.pid)
    } catch {}
  }
  process.on('exit', stop)

  const base = `http://127.0.0.1:${port}`
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, body: body ? JSON.stringify(body) : undefined })
    const { value } = await res.json()
    if (value?.error) throw new Error(`${value.error}: ${value.message}`)
    return value
  }
  for (let i = 0; ; i++) {
    try {
      await call('GET', '/status')
      break
    } catch (e) {
      if (i > 60) throw e
      await wait(150)
    }
  }
  const binary = globSync('/usr/{lib,libexec}/**/{webkit2gtk-4,webkitgtk-6}.*/MiniBrowser').sort()[0]
  const session = async () => {
    const { sessionId, capabilities } = await call('POST', '/session', {
      capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary, args: ['--automation'] } } },
    })
    const at = (p) => `/session/${sessionId}${p}`
    await call('POST', at('/timeouts'), { script: 60000, pageLoad: 30000 })
    await call('POST', at('/window/rect'), { width, height }).catch(() => {})
    return {
      version: `${capabilities.browserName} ${capabilities.browserVersion}`,
      go: (url) => call('POST', at('/url'), { url }),
      /** Run a function in the page. It may be async. */
      run: async (fn, ...args) => {
        const out = await call('POST', at('/execute/async'), {
          script: `const done = arguments[arguments.length - 1]; const args = [...arguments].slice(0, -1);
            Promise.resolve().then(() => (${fn})(...args)).then((ok) => done({ ok }), (e) => done({ error: String(e?.message ?? e) + ' ' + (e?.stack ?? '') }))`,
          args,
        })
        if (out?.error) throw new Error(out.error)
        return out?.ok
      },
      shot: () => call('GET', at('/screenshot')),
      click: async (css) => {
        const el = await call('POST', at('/element'), { using: 'css selector', value: css })
        await call('POST', at(`/element/${Object.values(el)[0]}/click`), {})
      },
      close: () => call('DELETE', at('')).catch(() => {}),
    }
  }
  return { session, stop }
}
