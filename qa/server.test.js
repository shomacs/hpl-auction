import assert from 'node:assert/strict'
import test from 'node:test'
import { room } from './room.js'
import { request } from 'node:http'

test('local assets, viewer reads, access checks and invalid requests', async t => {
  const { url, key, get, post } = await room(t)
  const before = await get()
  const home = await fetch(url)
  assert.match(await home.text(), /meta name="shared"/)
  assert.equal(home.headers.get('cache-control'), 'no-store')
  for (const asset of ['/app.js', '/style.css', '/engine.js', '/cricket.webp']) {
    const r = await fetch(url + asset)
    assert.equal(r.status, 200)
    assert.ok((await r.arrayBuffer()).byteLength > 0)
  }
  assert.equal((await fetch(url + '/missing')).status, 404)
  const api = url + '/api/state'
  assert.equal((await fetch(api, { method: 'PUT' })).status, 405)
  assert.equal((await fetch(api, { method: 'POST' })).status, 401)
  assert.equal((await fetch(api, { headers: { Origin: 'https://example.org' } })).status, 403)
  assert.equal((await post({ kind: 'login' }, 'wrong')).status, 401)
  assert.deepEqual(await (await post({ kind: 'login' }, key)).json(), before)
  assert.equal((await post('{')).status, 400)
  assert.equal((await post('x'.repeat(513000))).status, 413)
  assert.equal((await post({ kind: 'sold', version: before.version })).status, 409)
  assert.deepEqual(await get(), before)
})

test('simultaneous bids accept exactly one winner and 50 viewers see the same state', async t => {
  const { get, post } = await room(t)
  const { version } = await get()
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    post({ version, kind: 'bid', price: 300000 + i, team: i % 4 })))
  assert.equal(results.filter(r => r.status === 200).length, 1)
  assert.equal(results.filter(r => r.status === 409).length, 11)
  const winner = await results.find(r => r.ok).json()
  assert.equal(winner.version, version + 1)
  assert.equal(winner.bids.length, 1)
  const time = performance.now()
  const states = await Promise.all(Array.from({ length: 50 }, () => get()))
  t.diagnostic('50 concurrent local reads in ' + Math.round(performance.now() - time) + ' ms')
  for (const state of states) assert.deepEqual(state, winner)
})

test('pending bid, confirmed sale and undo survive database restarts', async t => {
  const { start, stop, get, post } = await room(t)
  const initial = await get()
  const persist = async (state, action) => {
    const res = await post({ ...action, version: state.version })
    assert.equal(res.status, 200)
    const next = await res.json()
    await stop()
    await start()
    assert.deepEqual(await get(), next)
    return next
  }
  const pending = await persist(initial, { kind: 'bid', team: 2, price: 350000 })
  const sold = await persist(pending, { kind: 'sold' })
  assert.deepEqual(sold.results[0], { id: initial.queue[0], team: 2, price: 350000 })
  const undone = await persist(sold, { kind: 'undo' })
  assert.deepEqual(undone, { ...initial, version: initial.version + 3 })
})

// Verify the same HPL #3 rules through the authenticated SQLite-backed HTTP route.
test('HPL #3 server rejects illegal bid increments and preserves valid sales after restart',async t=>{
  const { get,post,start,stop }=await room(t)
  let s=await get()
  const send=async (kind,params={})=>{
    const res=await post({kind,version:s.version,...params})
    assert.equal(res.status,200)
    s=await res.json()
  }
  const players=Array.from({length:36},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:500000}))
  await send('setup',{season:'hpl3',names:['A','B','C','D'],budget:10000000,players})
  assert.ok(s.pool.every(p=>p.base===100000))
  for(let i=1;i<=10;i++)await send('bid',{team:i%2,price:i*100000})
  const invalid=await post({kind:'bid',version:s.version,team:2,price:1300000})
  assert.equal(invalid.status,409)
  assert.match(await invalid.text(),/exact next bid/)
  assert.deepEqual(await get(),s)
  await send('bid',{team:2,price:1200000})
  await send('sold')
  assert.equal(s.results[0].price,1200000)
  await stop();await start()
  assert.deepEqual(await get(),s)
})

test('loopback host aliases allowed, arbitrary Host and cross-origin rejected',async t=>{
 const {url}=await room(t)
 const port=new URL(url).port
 const status=headers=>new Promise((resolve,reject)=>{const req=request(url,{headers},res=>{res.resume();resolve(res.statusCode)});req.on('error',reject);req.end()})
 assert.equal(await status({Host:'localhost:'+port}),200)
 assert.equal(await status({Host:'attacker.example:'+port}),403)
 assert.equal(await status({Host:'localhost:'+port,Origin:'http://localhost:'+port}),200)
 assert.equal(await status({Host:'localhost:'+port,Origin:'http://127.0.0.1:'+port}),403)
})

