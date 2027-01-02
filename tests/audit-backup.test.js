import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker,{Auction} from '../worker.js'
import {sample} from '../docs/engine.js'
import {postBackup,validateBackupURL} from '../audit-backup.js'
const admin='a'.repeat(48),viewer='v'.repeat(48),token='t'.repeat(64),url='https://script.google.com/macros/s/Synthetic_Deployment_0123456789/exec',origin='https://test.example'
const pool=Array.from({length:36},(_,i)=>({name:'Synthetic '+i,role:'Bowler'}))
const ack=id=>Response.json({ok:true,lastId:id})
function fixture(t,{registration=false,enabled=true}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close())
 let alarm=null,now=Date.now(),calls=[],received=new Map(),failed=false,lost=false,wrong=false,registrationCalls=0
 const storage={sql:{exec(q,...a){const r=db.prepare(q).all(...a);return {toArray:()=>r}}},transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}},async getAlarm(){return alarm},async setAlarm(at){alarm=at},async deleteAlarm(){alarm=null}}
 const env={AUCTION_KEY:admin,VIEWER_KEY:viewer,...(enabled?{HPL_AUDIT_BACKUP_URL:url,HPL_AUDIT_BACKUP_TOKEN:token}:{}),...(registration?{HPL_SHEET_ID:'Synthetic_Sheet_ID_0123456789',HPL_SHEET_GID:'12345'}:{})}
 function make(){
  const room=new Auction({storage},env)
  room.backup.clock=()=>now;room.alarms.clock=()=>now;room.registration.clock=()=>now
  room.backup.fetchImpl=async(u,o)=>{
    assert.equal(u,url);assert.equal(o.method,'POST');assert.equal(o.redirect,'manual')
    const body=JSON.parse(o.body);assert.equal(body.token,token);calls.push(body.events.map(e=>e.id))
    if(failed)throw Error('network '+token)
    for(const e of body.events){if(received.has(e.id))assert.deepEqual(received.get(e.id),e);else received.set(e.id,e)}
    if(lost){lost=false;throw Error('response lost')}
    return ack(body.events.at(-1).id-(wrong?1:0))
  }
  room.registration.fetchImpl=async()=>{
   registrationCalls++
   const headers=['Name','Age (must be 16 or above)','Which dates are you available to play? (Select all that apply)','What is your primary playing role?','Preferred batting position','How would you rate your batting skill?','Bowling skill level','Preferred bowling style','Wicketkeeping ability']
   const rows=pool.map(p=>[p.name,25,'23 Jan','Bowler','Opener','Advanced','Advanced','Spin','No'])
   return new Response([headers,...rows].map(r=>r.join(',')).join('\n'),{headers:{'Content-Type':'text/csv'}})
  }
  return room
 }
 let room=make()
 const call=(p,method='GET',key=admin,body)=>worker.fetch(new Request(origin+p,{method,headers:{Authorization:'Bearer '+key},...(body?{body:JSON.stringify(body)}:{})}),{...env,AUCTION:{idFromName:()=>0,get:()=>room}})
 const act=async(kind,params={})=>{const r=await call('/api/state','POST',admin,{version:room.readState()?.version??sample().version,kind,...params});assert.equal(r.status,200,await r.clone().text());return r.json()}
 const tick=async()=>{if(alarm!==null)now=Math.max(now,alarm);alarm=null;await room.alarm()}
 return {act,call,tick,setup:()=>act('setup',{season:'hpl3',names:['A','B','C','D'],budget:10000000,players:pool}),status:()=>room.backup.status(),state:()=>room.readState(),alarm:()=>alarm,calls,received,fail:v=>failed=v,lost:()=>lost=true,wrong:v=>wrong=v,restart:()=>{room=make()},regCalls:()=>registrationCalls,enable:()=>{env.HPL_AUDIT_BACKUP_URL=url;env.HPL_AUDIT_BACKUP_TOKEN=token}}
}
test('each completion schedules all interim bids, even with locked roster; acknowledgement cursor is durable and private',async t=>{
 const f=fixture(t)
 await f.setup();assert.ok(f.alarm());await f.tick()
 assert.deepEqual(f.calls,[[1]]);assert.equal(f.status().checkpoint,1)
 await f.act('bid',{team:0,price:100000});await f.act('bid',{team:1,price:200000});await f.act('back')
 assert.equal(f.status().checkpoint,1);assert.equal(f.alarm(),null)
 const result=await f.act('sold');assert.equal(result.results.length,1);assert.equal(result.results[0].price,100000)
 assert.equal(f.status().pending,4);assert.ok(f.alarm());await f.tick()
 assert.deepEqual(f.calls,[[1],[2,3,4,5]]);assert.equal(f.status().checkpoint,5)
 await f.act('unsold');await f.tick();assert.deepEqual(f.calls.at(-1),[6])
 await f.act('undo');await f.tick();assert.deepEqual(f.calls.at(-1),[7])
 f.restart();assert.equal(f.status().checkpoint,7);assert.equal(f.status().pending,0)
 assert.equal((await f.call('/api/audit','GET',viewer)).status,401)
 const privateStatus=await (await f.call('/api/audit')).json()
 assert.equal(privateStatus.backup.checkpoint,7);assert.doesNotMatch(JSON.stringify(privateStatus),new RegExp(token+'|script.google'))
 assert.ok(!Object.hasOwn(result,'backup'))
})
test('failed delivery never rolls back sale; lost acknowledgement retries identical IDs without duplication',async t=>{
 const f=fixture(t);await f.setup();await f.tick()
 f.fail(true);await f.act('bid',{team:0,price:100000});const s=await f.act('sold')
 await f.tick();assert.equal(f.status().status,'retrying');assert.equal(f.status().checkpoint,1);assert.deepEqual(f.state(),s);assert.ok(f.alarm())
 f.fail(false);f.lost();await f.tick();assert.equal(f.status().checkpoint,1);assert.equal(f.received.size,3)
 f.restart();await f.tick();assert.equal(f.status().checkpoint,3);assert.equal(f.received.size,3)
 assert.deepEqual(f.calls.slice(-3),[[2,3],[2,3],[2,3]])
 await f.act('unsold');f.wrong(true);await f.tick();assert.equal(f.status().checkpoint,3);assert.equal(f.status().status,'retrying')
 f.wrong(false);await f.tick();assert.equal(f.status().checkpoint,4)
})
test('backup and registration alarms are independent; bid locks registration only, reset resumes it',async t=>{
 const f=fixture(t,{registration:true});await f.setup()
 await f.tick();assert.equal(f.status().checkpoint,1);assert.equal(f.regCalls(),0);assert.ok(f.alarm())
 await f.tick();assert.equal(f.regCalls(),1);assert.ok(f.alarm())
 await f.act('bid',{team:0,price:100000});assert.equal(f.alarm(),null)
 await f.act('sold');assert.ok(f.alarm());await f.tick();assert.equal(f.status().checkpoint,3);assert.equal(f.regCalls(),1)
 await f.act('resetRehearsal',{confirm:'RESET REHEARSAL'});await f.tick();assert.equal(f.status().checkpoint,4);assert.ok(f.alarm())
 await f.tick();assert.equal(f.regCalls(),2)
})
test('enabling secrets after a completed lot backfills prior audit at first private access',async t=>{
 const f=fixture(t,{enabled:false});await f.setup();await f.act('unsold');assert.equal(f.alarm(),null);f.enable()
 const initial=await (await f.call('/api/audit')).json();assert.equal(initial.backup.pending,2);assert.ok(f.alarm());await f.tick()
 assert.deepEqual(f.calls,[[1,2]])
})
test('only exact Apps Script URL and response redirect; never send credentials or events to redirect',async()=>{
 for(const bad of ['http://script.google.com/macros/s/Synthetic_Deployment_0123456789/exec',url+'?x=1',url.replace('script.google.com','evil.example'),url.replace('/exec','/dev')])assert.throws(()=>validateBackupURL(bad))
 const events=[{id:7}],redirect='https://script.googleusercontent.com/macros/echo?user_content_key=opaque&lib=opaque'
 let calls=0
 const good=await postBackup(url,token,events,async(target,opts)=>{
  calls++;assert.equal(opts.redirect,'manual')
  if(calls===1){assert.equal(target,url);assert.equal(opts.method,'POST');assert.equal(JSON.parse(opts.body).token,token);return new Response(null,{status:302,headers:{Location:redirect}})}
  assert.equal(target,redirect);assert.equal(opts.method,'GET');assert.equal(opts.body,undefined);assert.equal(opts.headers.Authorization,undefined);return ack(7)
 })
 assert.equal(good,7);assert.equal(calls,2)
 for(const redirectLocation of ['https://accounts.google.com/login','https://script.googleusercontent.com.evil.com/macros/echo?user_content_key=x','https://script.googleusercontent.com/macros/other?user_content_key=x']){
  calls=0;await assert.rejects(()=>postBackup(url,token,events,async()=>{calls++;return new Response(null,{status:302,headers:{Location:redirectLocation}})}),/redirect/);assert.equal(calls,1)
 }
 calls=0;await assert.rejects(()=>postBackup(url,token,events,async()=>{calls++;return new Response(null,{status:307,headers:{Location:redirect}})}));assert.equal(calls,1)
})
