import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker,{Auction} from '../worker.js'
import {sample} from '../docs/engine.js'
const origin='https://test.example',admin='a'.repeat(48),viewer='v'.repeat(48),sheet='Synthetic_Sheet_ID_0123456789',gid='123456'
const pool=Array.from({length:36},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:100000,...(!i?{pastStats:{season:'S1',runs:22}}:{})}))
const captains=['Captain A','Captain B','Captain C','Captain D']
const headers=['Name','Age (must be 16 or above)','Which dates are you available to play? (Select all that apply)','What is your primary playing role?','Preferred batting position','How would you rate your batting skill?','Bowling skill level','Preferred bowling style','Wicketkeeping ability']
const quote=row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')
const row=(name,age=25)=>[name,age,'Saturday, 23 January 2027, Saturday, 30 January 2027','All-rounder','Middle Order','Advanced','Intermediate','Medium','Yes, comfortable keeping wickets']
const csv=(extra=[])=>[headers,...captains.map(n=>row(n)),...pool.map(p=>row(p.name)),...extra].map(quote).join('\n')
function fixture(t,{configured=true,secure=true}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close())
 let alarmTime=null,now=Date.parse('2027-01-03T00:00:00Z'),response=csv([row('New 1'),row('New 2')]),calls=0,hold=null
 const security={AUCTION_KEY:admin,...(secure?{VIEWER_KEY:viewer}:{}),...(configured?{HPL_SHEET_ID:sheet,HPL_SHEET_GID:gid}:{})}
 const sql={exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows}}}
 const storage={sql,transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}},
  async getAlarm(){return alarmTime},async setAlarm(at){alarmTime=at},async deleteAlarm(){alarmTime=null}}
 const sockets=[]
 const room=new Auction({storage,getWebSockets:()=>sockets},security)
 room.registration.clock=()=>now
 room.registration.fetchImpl=async(url,opts)=>{
   calls++
   assert.equal(url,'https://docs.google.com/spreadsheets/d/'+sheet+'/gviz/tq?gid='+gid+'&tqx=out:csv&tq=select%20B%2CD%2CF%2CG%2CH%2CI%2CJ%2CK%2CL%20where%20B%20is%20not%20null&headers=1')
   assert.equal(opts.redirect,'manual')
   if(hold)await hold
   return typeof response==='string'?new Response(response,{headers:{'Content-Type':'text/csv'}}):response
 }
 const env={...security,AUCTION:{idFromName:()=>0,get:()=>room},ASSETS:{fetch:()=>new Response('<title>HPL</title>')}}
 const call=(path,method='GET',headers={},body)=>worker.fetch(new Request(origin+path,{method,headers,body:body?JSON.stringify(body):undefined}),env)
 const action=body=>call('/api/state','POST',{Authorization:'Bearer '+admin},body)
 const sync=(body)=>call('/api/registration-sync',body?'POST':'GET',{Authorization:'Bearer '+admin},body)
 const setup=async()=>{const r=await action({kind:'setup',version:room.readState()?.version??sample().version,season:'hpl3',names:['A','B','C','D'],budget:10000000,captains,players:pool});if(!r.ok)throw Error(await r.text());return r.json()}
 return {room,call,action,sync,setup,env,security,sockets,alarm:()=>alarmTime,advance:ms=>now+=ms,calls:()=>calls,source:value=>response=value,hold:value=>hold=value}
}
test('Cloudflare private endpoint, scheduled sync, valid 42/44 registrations, stats and version preserved',async t=>{
 const f=fixture(t)
 assert.equal((await f.call('/api/registration-sync')).status,401)
 assert.equal((await f.call('/api/registration-sync','GET',{Authorization:'Bearer '+viewer})).status,401)
 assert.equal((await f.call('/api/registration-sync','GET',{Authorization:'Bearer '+admin,Origin:'https://evil.example'})).status,403)
 assert.match(await (await f.call('/')).text(),/registration-sync/)
 const initial=await f.setup();assert.ok(f.alarm())
 const login=await f.call('/api/access','POST',{Authorization:'Bearer '+viewer});const token=login.headers.get('set-cookie').split(';')[0].split('=')[1]
 const allowed={sent:[],send(s){this.sent.push(s)},close(){},deserializeAttachment:()=>token}
 const old={sent:[],closed:false,send(s){this.sent.push(s)},close(){this.closed=true}}
 f.sockets.push(allowed,old)
 await f.room.alarm()
 assert.equal(f.room.readState().pool.length,38);assert.equal(f.room.readState().version,initial.version+1)
 const check=await (await f.sync()).json()
 assert.equal(check.registrationCount,42);assert.equal(check.pending.length,0)
 assert.equal(check.rosterTotal,42);assert.equal(check.auctionPool,38)
 assert.equal(allowed.sent.length,1);assert.equal(old.sent.length,0);assert.ok(old.closed)
 assert.doesNotMatch(JSON.stringify(check),new RegExp(sheet))
 assert.equal(f.room.readState().pool[0].pastStats.runs,22)
 assert.equal(f.calls(),1)
 assert.ok(f.alarm())
 f.source(csv([row('New 1'),row('New 2'),row('New 3'),row('New 4'),row('Too Young',15),row('Duplicate'),row(' duplicate ')]))
 f.advance(300000);await f.room.alarm()
 assert.equal(f.room.readState().pool.length,40)
 assert.equal(f.room.readState().pool.some(p=>/duplicate|Too Young/i.test(p.name)),false)
 assert.equal(f.room.registration.review().invalidCount,1)
 assert.equal(f.room.registration.review().duplicateNames.length,1)
 assert.equal(f.room.registration.review().registrationCount,47)
 const v=f.room.readState().version
 await f.room.alarm();assert.equal(f.room.readState().version,v)
 const lock=await f.sync({kind:'lock',version:v});assert.equal(lock.status,200)
 assert.equal(f.alarm(),null);const count=f.calls()
 await f.room.alarm();await f.sync({kind:'sync'});assert.equal(f.calls(),count)
 assert.equal(f.room.readState().pool.length,40)
})
test('in-flight read racing first bid cannot change roster; errors do not expose source secrets',async t=>{
 const f=fixture(t);const initial=await f.setup()
 f.source(new Response('login or '+sheet,{headers:{'Content-Type':'text/html'}}))
 const failed=await (await f.sync({kind:'sync'})).json()
 assert.equal(failed.status,'error');assert.doesNotMatch(JSON.stringify(failed),new RegExp(sheet))
 assert.deepEqual(f.room.readState(),initial)
 f.source(csv([row('New 1'),row('New 2')]))
 let release;f.hold(new Promise(r=>release=r))
 const request=f.sync({kind:'sync'});await new Promise(setImmediate)
 const bid=await f.action({kind:'bid',version:initial.version,team:0,price:100000});assert.equal(bid.status,200)
 release();await request
 assert.equal(f.room.readState().pool.length,36);assert.equal(f.room.readState().bids.length,1)
 assert.equal(f.alarm(),null)
})
test('no configuration is safe; absent viewer protection prevents remote sync',async t=>{
 const f=fixture(t,{configured:false})
 assert.equal((await f.sync()).status,404);assert.doesNotMatch(await (await f.call('/')).text(),/registration-sync/)
 const g=fixture(t,{secure:false})
 assert.equal((await g.sync()).status,503);await g.room.alarm();assert.equal(g.calls(),0)
})

test('rehearsal reset restarts protected registration alarm and logs registration additions/locks',async t=>{
 const f=fixture(t);await f.setup()
 await f.room.alarm();assert.equal(f.room.readState().pool.length,38)
 let v=f.room.readState().version
 let lock=await f.sync({kind:'lock',version:v});assert.equal(lock.status,200)
 assert.equal(f.alarm(),null)
 v=f.room.readState().version
 const reset=await f.action({kind:'resetRehearsal',version:v,confirm:'RESET REHEARSAL'});assert.equal(reset.status,200)
 assert.ok(f.alarm());assert.equal(f.room.readState().pool.length,38)
 f.source(csv([row('New 1'),row('New 2'),row('New 3')]))
 await f.room.alarm();assert.equal(f.room.readState().pool.length,39)
 const result=await f.call('/api/audit','GET',{Authorization:'Bearer '+admin})
 assert.ok(result.ok);const events=(await result.json()).events
 assert.deepEqual(events.map(e=>e.action),['registrationSync','resetRehearsal','lockRoster','registrationSync','setup'])
 assert.deepEqual(events[0].details.rosterAdded,['New 3']);assert.equal(events[0].run,2)
})
