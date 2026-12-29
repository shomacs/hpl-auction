import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// One loopback server and one throwaway SQLite database per test.
export async function room(t) {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  const dir = await mkdtemp(join(tmpdir(), 'hpl-test-'))
  const key = randomBytes(24).toString('hex')
  const url = 'http://127.0.0.1:' + port
  let child
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  t.after(async () => {
    await stop()
    await rm(dir, { recursive: true, force: true })
  })
  async function start() {
    child = spawn(process.execPath, ['local.mjs'], {
      env: { ...process.env, PORT: String(port), AUCTION_KEY: key, HPL_DB: join(dir, 'test.sqlite') },
      stdio: ['ignore', 'pipe', 'inherit']
    })
    await Promise.race([
      once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) }),
      once(child, 'exit').then(() => { throw Error('Test server exited') })
    ])
  }
  const get = async () => {
    const res = await fetch(url + '/api/state')
    if (!res.ok) throw Error('GET failed ' + res.status)
    return res.json()
  }
  const post = (action, token = key) => fetch(url + '/api/state', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: typeof action === 'string' ? action : JSON.stringify(action)
  })
  await start()
  return { url, key, get, post, stop, start }
}
