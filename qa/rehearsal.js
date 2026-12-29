// Run with Playwright available to Node and Wrangler 4 on PATH.
// Use a disposable copy so a rehearsal never loads an existing room or key.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

const { chromium } = createRequire(import.meta.url)('playwright')

const screens = Number(process.env.HPL_SCREENS || 20)
assert.ok(Number.isInteger(screens) && screens >= 2 && screens <= 50, 'Use 2 to 50 screens')
test('one auctioneer and ' + (screens - 1) + ' viewers follow a bid and sale on the local Cloudflare runtime', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'hpl-rehearsal-'))
  let server, browser
  t.after(async () => {
    await browser?.close()
    if (server?.pid && server.exitCode === null && !server.signalCode) {
      const exit = once(server, 'exit')
      server.kill()
      await exit
    }
    await rm(cwd, { recursive: true, force: true })
  })
  for (const file of ['worker.js', 'docs', 'wrangler.toml']) {
    await cp(file, join(cwd, file), { recursive: true })
  }
  const key = randomBytes(24).toString('hex')
  await writeFile(join(cwd, '.dev.vars'), 'AUCTION_KEY=' + key, { mode: 0o600 })
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = String(socket.address().port)
  await new Promise(resolve => socket.close(resolve))
  const url = 'http://127.0.0.1:' + port
  server = spawn('wrangler', ['dev', '--local', '--ip', '127.0.0.1', '--port', port, '--inspector-port', '0'], {
    cwd, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }
  })
  await once(server, 'spawn')
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error('Wrangler exited before startup')
    if ((await fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null))?.ok) break
    await delay(150)
  }
  const initial = await (await fetch(url + '/api/state')).json()
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const errors = []
  let reads = 0, connections = 0
  const pages = await Promise.all(Array.from({ length: screens }, async () => {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
    p.setDefaultTimeout(16000)
    p.on('pageerror', err => errors.push(err.message))
    p.on('response', res => { if (res.status() >= 400) errors.push([res.status(), res.url()]) })
    p.on('request', req => {
      if (req.url() === url + '/api/state' && req.method() === 'GET') reads++
    })
    const snapshot = p.waitForEvent('websocket', ws => ws.url().endsWith('/api/live')).then(async ws => {
      connections++
      const frame = await ws.waitForEvent('framereceived')
      assert.deepEqual(JSON.parse(frame.payload), initial)
    })
    await Promise.all([p.goto(url), snapshot])
    await p.locator('.badge').filter({ hasText: 'Live' }).waitFor()
    assert.equal(await p.locator('#bid').count(), 0)
    return p
  }))
  const [host, ...viewers] = pages
  await host.click('[data-act=account]')
  await host.fill('[name=key]', key)
  await host.click('#login button')
  await host.selectOption('[name=team]', '1')
  await host.fill('[name=price]', '350000')
  async function observe(selector, value) {
    const start = performance.now()
    await Promise.all(pages.map(p => p.locator(selector).filter({ hasText: value }).waitFor()))
    t.diagnostic('All ' + screens + ' screens showed ' + value + ' within ' + Math.ceil(performance.now() - start) + ' ms of checking')
  }
  await host.click('#bid .primary')
  await observe('.score', initial.names[1])
  await host.click('[data-act=sold]')
  await host.click('[data-act=confirm-sold]')
  await observe('section h2', '13 / 50 players')
  for (const p of viewers) {
    assert.equal(await p.locator('#bid').count(), 0)
    assert.match(await p.locator('aside .result').first().innerText(), /₹3\.5 L/)
  }
  const final = await (await fetch(url + '/api/state')).json()
  assert.equal(final.version, initial.version + 2)
  assert.deepEqual(final.results[0], { id: initial.queue[0], team: 1, price: 350000 })
  assert.equal(connections, screens)
  assert.equal(reads, screens, 'bid and sale should arrive without extra HTTP reads')
  t.diagnostic(reads + ' initial reads, ' + connections + ' live connections, no follow-up reads')
  assert.deepEqual(errors, [])

  // Reuse a viewer and block sockets to test recovery without another page load.
  const fallback = viewers[0]
  await fallback.clock.install()
  await fallback.routeWebSocket('**/api/live', ws => ws.close())
  await fallback.reload()
  await fallback.locator('.badge').filter({ hasText: '30s refresh' }).waitFor()
  await host.click('nav [data-act=history]')
  await host.click('[data-act=undo]')
  await host.click('[data-act=confirm-undo]')
  await host.locator('dialog').waitFor({ state: 'hidden' })
  await fallback.clock.fastForward(31000)
  await fallback.locator('section h2').filter({ hasText: '12 / 50 players' }).waitFor()
  assert.deepEqual(await (await fetch(url + '/api/state')).json(), { ...initial, version: initial.version + 3 })
  assert.deepEqual(errors, [])
  t.diagnostic('Blocked viewer recovered the undo on its first fallback read')
})
