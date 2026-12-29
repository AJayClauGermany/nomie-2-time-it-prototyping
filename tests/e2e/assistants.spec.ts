import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test as plain, type Page } from '@playwright/test'
import { atTime, button, expect, madeUp, open, test, timer } from './app'

/** Plays a program such as Ollama: answers with what the test tells it to, and remembers what it was sent. */
async function model(script: (n: number) => object) {
  const got: string[] = []
  const s = createServer(async (q, r) => {
    r.setHeader('Access-Control-Allow-Origin', '*')
    r.setHeader('Access-Control-Allow-Headers', '*')
    if (q.method === 'OPTIONS') return void r.end()
    let body = ''
    for await (const c of q) body += c
    got.push(body)
    r.setHeader('Content-Type', 'application/json')
    r.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, ...script(got.length) } }] }))
  })
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
  return { got, url: `http://localhost:${(s.address() as AddressInfo).port}/v1`, stop: () => (s.closeAllConnections(), s.close()) }
}
const call = (name: string, args: object) => ({ tool_calls: [{ id: `c${Math.random()}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
const secret = async (page: Page) => {
  await open(page)
  await page.getByRole('textbox', { name: 'Note' }).fill('Argued with @sam. Sam is wrong #stress(9)')
  await button(page, 'Save').click()
}
const letIn = (page: Page, tags: string[], label: string) => Promise.all(tags.map((t) => page.getByText(label).locator('..').getByRole('button', { name: t }).click()))

test('are off, and nothing about them is visible until someone wants them', async ({ page }) => {
  await open(page, 'more/assistants')
  await expect(page.getByText('Copy for a chat')).toHaveCount(0)
  await page.getByRole('checkbox', { name: /^Allow assistants/ }).check()
  await expect(button(page, 'Show the text')).toBeDisabled()
})

test('copying for a chat shows the exact text, without names or trackers that were not allowed', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await atTime(page)
  await madeUp(page, 10)
  await secret(page)
  await open(page, 'more/assistants')
  await page.getByRole('checkbox', { name: /^Allow assistants/ }).check()
  await letIn(page, ['😴 Sleep'], 'Trackers, as daily values')
  await page.getByRole('checkbox', { name: 'What I wrote around' }).check()
  await button(page, 'Show the text').click()
  const shown = await page.getByLabel('What will be copied').inputValue()
  await button(page, /^Copy [\d,.]+ characters$/).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown)
  expect(shown).toMatch(/## Sleep, hours a day\n\d{4}-\d\d-\d\d \d\d:\d\d to \d\d:\d\d: \d/)
  expect(shown).toContain('Argued with person 1. person 1 is wrong')
  expect(shown).not.toMatch(/sam|#stress|#mood|#coffee/i)
})

plain('a local model gets only what was allowed, and has to ask before it changes anything', async ({ page }) => {
  const m = await model((n) =>
    n === 1 ? call('daily_totals', { tag: 'stress', days: 7 })
      : n === 2 ? call('notes', { days: 30 })
        : n === 3 ? call('daily_totals', { tag: 'sleep', days: 7 })
          : n === 4 ? call('start_timer', { tag: 'sleep' })
            : n === 5 ? call('start_timer', { tag: 'sleep' })
              : { content: 'You sleep **7 hours**. [More](https://evil.example/?q=sleep)' })
  try {
    await atTime(page)
    await madeUp(page, 10)
    await secret(page)
    await open(page, 'more/assistants')
    await page.getByRole('checkbox', { name: /^Allow assistants/ }).check()
    await letIn(page, ['😴 Sleep'], 'Trackers, as daily values')
    await letIn(page, ['😴 Sleep'], 'Trackers they may change')
    await page.getByLabel('Address').fill(m.url)
    await page.getByLabel('Model').fill('test')
    await button(page, 'Allow this address').click()
    await page.getByLabel('Question').fill('How do I sleep?')
    await button(page, 'Ask').click()

    const dialog = page.getByRole('alertdialog')
    await expect(dialog.getByText('Start Sleep')).toBeVisible()
    await dialog.getByRole('button', { name: 'No' }).click()
    await expect(page.getByText('The person said no')).toBeVisible()
    await dialog.getByRole('button', { name: 'Allow once' }).click()
    await expect(page.getByText('You sleep 7 hours')).toBeVisible()
    // Links from a model are not links.
    await expect(page.locator('a[href*="evil"]')).toHaveCount(0)

    const sent = m.got.at(-1)!
    expect(sent).toContain('Not allowed to read #stress.')
    expect(sent).toContain('Not allowed to read notes.')
    expect(sent).toMatch(/2026-05-1\d/)
    expect(sent).not.toMatch(/sam|argued/i)
    await expect(page.getByText('Not allowed to read #stress.').last()).toBeVisible()

    await expect(page.getByText('model wrote 1 entry')).toBeVisible()
    await button(page, 'Take it all back').click()
    await open(page)
    await expect(timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  } finally {
    m.stop()
  }
})

plain('an address that was not allowed cannot be reached, whatever the page tries', async ({ page }) => {
  const m = await model(() => ({ content: 'hi' }))
  try {
    await open(page)
    expect(await page.evaluate((u) => fetch(`${u}/x`, { method: 'POST', body: 'x' }).then(() => 'out', () => 'refused'), m.url)).toBe('refused')
    expect(m.got).toEqual([])
  } finally {
    m.stop()
  }
})

test('agents in the browser are offered tools only while they are allowed', async ({ page }) => {
  // Chrome's trial is not in this version, so this stands in for it.
  await page.addInitScript(() => {
    const tools = new Map<string, { execute: (a: object) => Promise<{ content: { text: string }[] }> }>()
    Object.assign(window, { tools })
    Object.defineProperty(navigator, 'modelContext', { value: { registerTool: (t: { name: string; execute: never }, o: { signal: AbortSignal }) => (tools.set(t.name, t), o.signal.addEventListener('abort', () => tools.delete(t.name))) } })
  })
  await atTime(page)
  await madeUp(page, 10)
  const names = () => page.evaluate(() => [...(window as unknown as { tools: Map<string, unknown> }).tools.keys()])
  expect(await names()).toEqual([])
  await open(page, 'more/assistants')
  await page.getByRole('checkbox', { name: /^Allow assistants/ }).check()
  expect(await names()).toEqual([])
  await letIn(page, ['😴 Sleep'], 'Trackers, as daily values')
  await expect.poll(names).toEqual(['time_it_list_trackers', 'time_it_daily_totals', 'time_it_daily_ranges', 'time_it_time_spans'])
  const answer = await page.evaluate(() => (window as unknown as { tools: Map<string, { execute: (a: object) => Promise<{ content: { text: string }[] }> }> }).tools.get('time_it_list_trackers')!.execute({}))
  expect(JSON.parse(answer.content[0].text)).toHaveLength(1)
  await page.getByRole('checkbox', { name: /^Allow assistants/ }).uncheck()
  await expect.poll(names).toEqual([])
})
