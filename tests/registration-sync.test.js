import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {change,sample,rosterOpen} from '../docs/engine.js'
import {createRegistrationSync,registrationSource} from '../registration-sync.mjs'
const names=['Horizon Warriors','Horizon Smashers','SH Blasters','SunRisers Horizon']
const captains=['Synthetic Captain 1','Synthetic Captain 2','Synthetic Captain 3','Synthetic Captain 4']
const pool=Array.from({length:36},(_,i)=>({name:'Synthetic player '+(i+1),role:'Bowler',base:100000,...(i===0?{pastStats:{season:'Season 1',runs:20,fours:2,sixes:1}}:{})}))
const initial=change(sample(),{kind:'setup',version:sample().version,season:'hpl3',names,captains,budget:10000000,players:pool})
const headers=['Name','Age (must be 16 or above)','Which dates are you available to play? (Select all that apply)','What is your primary playing role?','Preferred batting position','How would you rate your batting skill?','Bowling skill level','Preferred bowling style','Wicketkeeping ability']
const sourceId='Synthetic_Sheet_ID_0123456789',gid='123456',key='synthetic-auction-key-0123456789'
const quoted=row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')
const row=(name,age=25)=>[name,age,'Saturday, 23 January 2027, Saturday, 30 January 2027','All-rounder','Middle Order','Advanced','Intermediate','Medium','Yes, comfortable keeping wickets']
const csv=(extra=[])=>[headers,...captains.map(n=>row(n)),...pool.map(p=>row(p.name)),...extra].map(quoted).join('\n')
function fixture(t,initialCSV=csv([row('New 1'),row('New 2')])){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close())
 db.exec('CREATE TABLE room (id INTEGER PRIMARY KEY,state TEXT)')
 db.prepare('INSERT INTO room VALUES(1,?)').run(JSON.stringify(initial))
 let text=initialCSV,calls=0,blocked=false
 const registration=createRegistrationSync({db,sheetId:sourceId,gid,key,fetchImpl:async(url,options)=>{
  calls++
  assert.equal(url,'https://docs.google.com/spreadsheets/d/'+sourceId+'/gviz/tq?gid='+gid+'&tqx=out:csv&tq=select%20B%2CD%2CF%2CG%2CH%2CI%2CJ%2CK%2CL%20where%20B%20is%20not%20null&headers=1')
  assert.equal(options.redirect,'manual');assert.equal(options.method,'GET')
  return blocked?new Response('<html>Sign in</html>',{headers:{'Content-Type':'text/html'}}):new Response(text,{headers:{'Content-Type':'text/csv'}})
 }})
 const get=()=>JSON.parse(db.prepare('SELECT state FROM room WHERE id=1').get().state)
 const put=s=>db.prepare('UPDATE room SET state=? WHERE id=1').run(JSON.stringify(s))
 const request=(body,token=key)=>registration.handle(new Request('http://127.0.0.1:8041/api/registration-sync',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined}))
 return {db,registration,get,put,request,setCSV:value=>text=value,blocked:value=>blocked=value,calls:()=>calls}
}
test('only fixed Google domain and literal selected columns; invalid IDs rejected',()=>{
 assert.match(registrationSource(sourceId,gid),/^https:\/\/docs\.google\.com\/spreadsheets\/d\//)
 for(const [id,g] of [['https://example.com',gid],[sourceId,'1&foo=2'],[sourceId,'../../evil'],['a',gid]])assert.throws(()=>registrationSource(id,g))
})
test('42 source registrations automatically join 38-player pool; 44 increases target to 10',async t=>{
 const f=fixture(t),before=f.get()
 assert.equal((await f.request(null,'wrong')).status,401)
 const synced=await f.registration.sync()
 assert.equal(synced.registrationCount,42);assert.equal(synced.rosterTotal,42);assert.equal(synced.auctionPool,38)
 assert.equal(synced.pending.length,0);assert.equal(synced.addedCount,2)
 assert.equal(f.get().pool.at(-1).availability,'23 Jan, 30 Jan')
 assert.doesNotMatch(JSON.stringify(f.get().pool.at(-1)),/age|phone|flat/i)
 assert.equal(f.get().version,before.version+1)
 assert.deepEqual(f.get().pool[0].pastStats,before.pool[0].pastStats)
 assert.deepEqual(f.get().bids,before.bids);assert.deepEqual(f.get().results,before.results)
 assert.equal(f.get().budget,before.budget)
 let s=f.get();s=change(s,{kind:'importPastStats',version:s.version,rows:[{name:'New 1',stats:{season:'Historical',runs:10}}]});f.put(s)
 f.setCSV(csv([row('New 1'),row('New 2'),row('New 3'),row('New 4')]))
 const updated=await f.registration.sync();assert.equal(updated.registrationCount,44)
 assert.equal(f.get().pool.length,40);assert.equal(f.get().pool.find(p=>p.name==='New 1').pastStats.runs,10)
 const v=f.get().version;await f.registration.sync();assert.equal(f.get().version,v)
})
test('underage and duplicate rows withheld; failed read leaves active roster unchanged',async t=>{
 const f=fixture(t,csv([row('New 1'),row('New 2'),row('New 3'),row('New 4'),row('Duplicate'),row(' duplicate '),row('Too Young',15)]))
 const r=await f.registration.sync()
 assert.equal(r.registrationCount,47);assert.equal(r.invalidCount,1);assert.deepEqual(r.duplicateNames,['duplicate'])
 assert.equal(f.get().pool.length,40)
 assert.ok(!f.get().pool.some(p=>p.name==='Too Young'||/duplicate/i.test(p.name)))
 const before=f.get();f.blocked(true)
 const failed=await f.registration.sync();assert.equal(failed.status,'error');assert.match(failed.error,/CSV|access/)
 assert.deepEqual(f.get(),before)
})
test('manual roster lock and first bid stop polling; existing pool remains',async t=>{
 const f=fixture(t)
 await f.registration.sync();const before=f.get(),calls=f.calls()
 const lock=await f.request({kind:'lock',version:before.version});assert.equal(lock.status,200)
 assert.ok(!rosterOpen(f.get()));assert.equal(f.get().rosterLocked,true)
 assert.equal(f.get().pool.length,38)
 await f.registration.sync();assert.equal(f.calls(),calls)
 const g=fixture(t);const s=g.get();g.put(change(s,{kind:'bid',team:0,price:100000,version:s.version}))
 await g.registration.sync();assert.equal(g.calls(),0)
})

