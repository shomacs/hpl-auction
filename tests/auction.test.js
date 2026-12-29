import test from 'node:test'
import assert from 'node:assert/strict'
import {change,sample,balance,points} from '../docs/engine.js'
import worker,{Auction} from '../worker.js'
import {DatabaseSync} from 'node:sqlite'

const demo=sample()
const apply=(s,kind,data={})=>change(s,{kind,version:s.version,...data})
const start=()=>apply(demo,'setup',{names:demo.names,players:demo.pool,budget:demo.budget})
const bid=(s,team=0,price=500000)=>apply(s,'bid',{team,price})

test('4 crore combined, old scoring and banker rounding',()=>{
  assert.equal(start().budget*4,40000000)
  assert.equal(points(['','Middle Order','All Rounder','Advanced','Advanced','Medium','No']),400)
  assert.equal(points(['','Middle Order','Batsman','Advanced','NA','None','No']),200)
})
test('minimums, increments and purse limit',()=>{
  const s=start()
  assert.throws(()=>bid(s,0,1))
  assert.throws(()=>bid(s,0,10000001))
  assert.throws(()=>bid(bid(s),0,550000))
  assert.throws(()=>bid(bid(s),1,549999))
  const sold=apply(bid(bid(s),1,550000),'sold')
  assert.equal(balance(sold,1),9450000)
  assert.equal(balance(sold,0),10000000)
  assert.throws(()=>bid(sold,1,9500000))
  assert.equal(balance(apply(sold,'undo'),1),10000000)
})
test('cannot switch player or mark unsold with a bid',()=>{
  const s=bid(start())
  assert.throws(()=>apply(s,'pick',{id:3}))
  assert.throws(()=>apply(s,'unsold'))
  const recalled=apply(apply(apply(s,'back'),'unsold'),'recall')
  assert.equal(recalled.queue.at(-1),0)
  assert.equal(new Set(recalled.queue).size,50)
})
test('read-only spectators, authenticated updates and stale write rejection',async()=>{
  const db=new DatabaseSync(':memory:')
  const sql={exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows}}}
  const room=new Auction({storage:{sql}})
  const env={AUCTION_KEY:'a'.repeat(32),AUCTION:{idFromName:x=>x,get:()=>room}}
  const post=(token)=>worker.fetch(new Request('https://example.org/api/state',{
    method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({kind:'unsold',version:demo.version})
  }),env)
  assert.equal((await post('bad')).status,401)
  const responses=await Promise.all([post(env.AUCTION_KEY),post(env.AUCTION_KEY)])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409])
  const r=await worker.fetch(new Request('https://example.org/api/state'),env)
  assert.equal((await r.json()).version,demo.version+1)
})
