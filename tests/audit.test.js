import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {change,sample,balance,rosterOpen} from '../docs/engine.js'
import worker,{Auction} from '../worker.js'
const admin='a'.repeat(48),viewer='v'.repeat(48),origin='https://test.example'
const players=Array.from({length:38},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:100000,...(!i?{pastStats:{season:'S1',runs:12},pastRecords:[{season:'S1',runs:12},{season:'S2',runs:32}]}:{})}))
const captains=['Captain A','Captain B','Captain C','Captain D']
const teams=['A','B','C','D']
function roomFixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close())
 const sql={exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows}}}
 const storage={sql,transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}
 const security={AUCTION_KEY:admin,VIEWER_KEY:viewer},sockets=[]
 let room=new Auction({storage,getWebSockets:()=>sockets},security)
 const env={...security,AUCTION:{idFromName:()=>0,get:()=>room}}
 const call=(path,method='GET',key=null,body=null,headers={})=>worker.fetch(new Request(origin+path,{method,headers:{...(key?{Authorization:'Bearer '+key}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})}),env)
 const act=async(kind,params={})=>{const r=await call('/api/state','POST',admin,{kind,version:room.readState()?.version??sample().version,...params});assert.equal(r.status,200,await r.clone().text());return r.json()}
 const getAudit=async(path='/api/audit')=>{const r=await call(path,'GET',admin);assert.equal(r.status,200);return r.json()}
 return {db,call,act,getAudit,sockets,state:()=>room.readState(),restart:()=>{room=new Auction({storage,getWebSockets:()=>sockets},security)}}
}
test('explicit rehearsal reset preserves roster, captain stats, purse and historical ledger; reset and stale requests are safe',async t=>{
 const f=roomFixture(t)
 await f.act('setup',{season:'hpl3',names:teams,captains,players,budget:10000000})
 await f.act('importPastStats',{rows:[{name:captains[0],stats:{season:'S1',runs:25}}]})
 await f.act('lockRoster')
 await f.act('pick',{id:1})
 await f.act('bid',{team:0,price:100000})
 await f.act('bid',{team:1,price:200000})
 await f.act('back')
 await f.act('sold')
 await f.act('unsold')
 await f.act('undo')
 const old=f.state(),ledger=await f.getAudit()
 assert.equal(ledger.total,10)
 assert.equal(ledger.events.find(e=>e.action==='sold').purseAfter,9900000)
 assert.equal(ledger.events.find(e=>e.action==='back').amount,200000)
 assert.equal(ledger.events.find(e=>e.action==='undo').outcome,'Result reversed')
 assert.equal(ledger.events.find(e=>e.action==='sold').player,'Synthetic 1')
 assert.equal((await f.call('/api/state','POST',admin,{kind:'resetRehearsal',version:old.version})).status,409)
 assert.equal((await f.call('/api/state','POST',viewer,{kind:'resetRehearsal',confirm:'RESET REHEARSAL',version:old.version})).status,401)
 assert.equal((await f.call('/api/state','POST',admin,{kind:'resetRehearsal',confirm:'RESET REHEARSAL',version:old.version-1})).status,409)
 assert.deepEqual(f.state(),old);assert.equal((await f.getAudit()).total,10)
 const reset=await f.act('resetRehearsal',{confirm:'RESET REHEARSAL'})
 assert.equal(reset.version,old.version+1);assert.deepEqual(reset.pool,old.pool)
 assert.deepEqual(reset.captains,old.captains);assert.deepEqual(reset.captainPastRecords,old.captainPastRecords)
 assert.deepEqual(reset.names,old.names);assert.equal(reset.budget,old.budget)
 assert.equal(reset.round,1);assert.equal(reset.queue.length,38);assert.equal(reset.queue[0],0)
 assert.equal(reset.bids.length,0);assert.equal(reset.results.length,0);assert.ok(rosterOpen(reset))
 assert.deepEqual(teams.map((_,i)=>balance(reset,i)),[10000000,10000000,10000000,10000000])
 const after=await f.getAudit();assert.equal(after.total,11);assert.equal(after.events[0].run,2);assert.equal(after.events[0].action,'resetRehearsal')
 assert.equal(after.events[0].details.changes.find(x=>x.change==='removed').player,'Synthetic 1')
 assert.deepEqual(after.events.slice(1),ledger.events)
 f.restart();assert.deepEqual(await f.getAudit(),after)
 await f.act('bid',{team:2,price:100000});assert.equal((await f.getAudit()).events[0].run,2)
})
test('admin audit pages and filters do not leak into viewers or live snapshots',async t=>{
 const f=roomFixture(t),login=await f.call('/api/access','POST',viewer)
 const cookie=login.headers.get('set-cookie').split(';')[0],token=cookie.split('=')[1]
 const socket={messages:[],send(x){this.messages.push(JSON.parse(x))},close(){},deserializeAttachment:()=>token};f.sockets.push(socket)
 await f.act('setup',{season:'hpl3',names:teams,captains,players,budget:10000000})
 await f.act('bid',{team:0,price:100000});await f.act('sold')
 assert.equal((await f.call('/api/audit')).status,401)
 assert.equal((await f.call('/api/audit','GET',viewer,null,{Cookie:cookie})).status,401)
 assert.equal((await f.call('/api/audit','GET',admin,null,{Origin:'https://evil.example'})).status,403)
 assert.equal((await f.call('/api/audit','DELETE',admin)).status,405)
 assert.equal((await f.call('/api/audit?limit=999','GET',admin)).status,400)
 assert.equal((await f.call('/api/audit?action=bad%27','GET',admin)).status,400)
 const first=await f.getAudit('/api/audit?limit=2');assert.equal(first.total,3);assert.equal(first.events.length,2);assert.ok(first.nextBefore)
 const second=await f.getAudit('/api/audit?limit=2&before='+first.nextBefore)
 assert.deepEqual(second.events.map(e=>e.action),['setup']);assert.equal(second.nextBefore,null)
 const filtered=await f.getAudit('/api/audit?action=bid&run=1')
 assert.equal(filtered.matching,1);assert.equal(filtered.total,3);assert.equal(filtered.events[0].action,'bid')
 const visible=await (await f.call('/api/state','GET',null,null,{Cookie:cookie})).json()
 assert.ok(!Object.hasOwn(visible,'audit'));assert.ok(socket.messages.every(s=>!Object.hasOwn(s,'audit')))
 assert.ok(first.events.every(e=>/^\d{4}-\d{2}-\d{2}T/.test(e.timestamp)))
 assert.doesNotMatch(JSON.stringify(first),new RegExp(admin+'|'+viewer))
})
test('allocation and recall audit captures every player outcome and irreversible event IDs',async t=>{
 const f=roomFixture(t);await f.act('setup',{season:'hpl3',names:teams,captains,players,budget:10000000})
 while(f.state().queue.length)await f.act('unsold')
 await f.act('recall')
 while(f.state().queue.length)await f.act('unsold')
 await f.act('allocate',{order:[0,1,2,3],playerOrder:f.state().results.map(r=>r.id)})
 const a=await f.getAudit()
 assert.equal(a.events[0].action,'allocate')
 assert.equal(a.events[0].details.changes.filter(r=>r.change==='recorded'&&r.team!==null).length,36)
 assert.equal(f.state().results.filter(r=>r.team===null).length,2)
 const recall=a.events.find(r=>r.action==='recall');assert.equal(recall.details.changes.filter(r=>r.change==='removed').length,38)
 assert.equal(new Set(a.events.map(r=>r.id)).size,a.events.length)
})
