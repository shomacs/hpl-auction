import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

// Drive the real browser scheduling code under a virtual clock. One tab
// follows the same schedule as the other 49, with no real network requests.
function client(blocked = false) {
  let now = 0, reads = 0, connections = 0, current, poll, interval
  const events = {}
  const app = {}, badge = {}
  const page = { version: 0 }
  const on = (type, fn) => { events[type] = fn }
  const ctx = vm.createContext({
    URL, Date: { now: () => now }, location: { href: 'https://test.invalid/', protocol: 'https:' },
    document: { hidden: false, addEventListener: on, querySelector: q => q === '.badge' ? badge : app },
    window: { addEventListener: on },
    setInterval(fn, ms) { poll = fn; interval = ms },
    WebSocket: class {
      constructor(url) {
        assert.equal(url.href, 'wss://test.invalid/api/live')
        connections++
        if (blocked) throw Error('Socket blocked')
        this.readyState = 1
        current = this
      }
      close() { this.readyState = 3; this.onclose() }
    },
    read: async () => { reads++; return { ...page } }
  })
  const source = readFileSync('docs/app.js', 'utf8').replace(/^import .*$/gm, '').replace(/\nstart\(\)\s*$/, '')
  vm.runInContext(source, ctx)
  vm.runInContext('live=true; state={version:0}; api=read; accept=s=>{state=s}; watchRoom(true)', ctx)
  return {
    async advance(ms, noisy = false) {
      const end = now + ms
      while (now + interval <= end) {
        now += interval
        await poll()
        if (noisy) {
          await events.online()
          await events.visibilitychange()
        }
      }
    },
    page, badge,
    deliver(version) { current.onmessage({ data: JSON.stringify({ version }) }) },
    version: () => vm.runInContext('state.version', ctx),
    counts: () => ({ reads, connections }),
    // Include one page navigation and one initial GET per tab.
    totalFor50: () => 50 * (2 + reads + connections)
  }
}

const sixHours = 6 * 60 * 60 * 1000
test('six hours of idle live connections leave ample daily request capacity', async () => {
  const c = client()
  await c.advance(sixHours)
  assert.deepEqual(c.counts(), { reads: 360, connections: 1 })
  assert.equal(c.totalFor50(), 18150)
})

test('six hours of failed connections stay bounded even with repeated online and tab events', async () => {
  const c = client(true)
  c.page.version = 2
  await c.advance(30000, true)
  assert.equal(c.version(), 2)
  assert.equal(c.badge.textContent, '30s refresh')
  await c.advance(sixHours - 30000, true)
  assert.deepEqual(c.counts(), { reads: 720, connections: 361 })
  assert.equal(c.totalFor50(), 54150)
})

test('frequent pushes suppress polling and older snapshots cannot roll back a bid', async () => {
  const c = client()
  for (let i = 1; i <= 2160; i++) {
    await c.advance(10000)
    c.deliver(i)
  }
  c.deliver(1)
  assert.equal(c.version(), 2160)
  assert.deepEqual(c.counts(), { reads: 0, connections: 1 })
})

test('a missed update is recovered by the safety read and a fresh subscription', async () => {
  const c = client()
  c.page.version = 1
  await c.advance(60000)
  assert.equal(c.version(), 1)
  await c.advance(10000)
  assert.equal(c.counts().connections, 2)
  c.deliver(2)
  assert.equal(c.version(), 2)
  assert.equal(c.badge.textContent, 'Live')
})
