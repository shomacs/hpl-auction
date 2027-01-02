// Local-server-only read-only registration synchronization.
// No Google credentials, no form modification, no source ID in auction state.
import {timingSafeEqual} from 'node:crypto'
import {change,rosterOpen} from './docs/engine.js'
import {AuditLedger} from './audit-ledger.js'
import {registrationSource,parseRegistrations,fetchText,normalize,blankReview} from './registration-source.js'
export {registrationSource} from './registration-source.js'
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
function fail(message){throw Error(message)}
function requireValue(ok,message){if(!ok)fail(message)}
function sameKey(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false
 const x=Buffer.from(a),y=Buffer.from(b)
 return x.length===y.length&&timingSafeEqual(x,y)
}
export function createRegistrationSync({db,sheetId,gid,key,fetchImpl=fetch,clock=()=>new Date().toISOString()}){
 const audit=new AuditLedger({exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows}}},clock)
 db.exec('CREATE TABLE IF NOT EXISTS registration_review (id INTEGER PRIMARY KEY, snapshot TEXT)')
 let source,configurationError,inFlight=null
 try{source=registrationSource(sheetId,gid)}catch(e){configurationError=e.message}
 const getState=()=>{
  const row=db.prepare('SELECT state FROM room WHERE id=1').get()
  return row?JSON.parse(row.state):null
 }
 const saved=()=>{
  const row=db.prepare('SELECT snapshot FROM registration_review WHERE id=1').get()
  return row?JSON.parse(row.snapshot):blankReview()
 }
 const save=review=>db.prepare('INSERT OR REPLACE INTO registration_review VALUES (1,?)').run(JSON.stringify(review))
 const known=s=>new Set([...(s?.pool||[]).map(p=>p.name),...(s?.captains||[])].map(normalize))
 const review=()=>{
  const s=getState(),prev=saved(),current=known(s)
  const pending=prev.pending.filter(p=>!current.has(normalize(p.name)))
  return {...prev,pending,rosterTotal:current.size,auctionPool:s?.pool?.length||0,captains:s?.captains?.length||0,locked:!s||!rosterOpen(s),
    status:configurationError?'error':!s||!rosterOpen(s)?'locked':inFlight?'syncing':prev.status,
    error:configurationError||prev.error}
 }
 async function sync(){
  if(configurationError||!getState()||!rosterOpen(getState()))return review()
  if(inFlight){await inFlight;return review()}
  inFlight=(async()=>{
   try{
    const parsed=parseRegistrations(await fetchText(source,fetchImpl))
    db.exec('BEGIN IMMEDIATE')
    try{
      const s=getState()
      if(!s||!rosterOpen(s)){db.exec('ROLLBACK');return}
      const current=known(s),seen=new Set(parsed.seen)
      const missingExisting=[...current].filter(n=>!seen.has(n))
      const additions=parsed.eligible.filter(p=>!current.has(normalize(p.name)))
      if(additions.length){
        const next=change(s,{kind:'addPlayers',version:s.version,players:additions})
        audit.record(s,next,{kind:'registrationSync'})
        db.prepare('UPDATE room SET state=? WHERE id=1').run(JSON.stringify(next))
      }
      save({status:'ready',registrationCount:parsed.registrationCount,lastChecked:clock(),lastSuccessful:clock(),pending:[],addedCount:additions.length,invalidCount:parsed.invalidCount,duplicateNames:parsed.duplicateNames,missingExisting,error:null})
      db.exec('COMMIT')
    }catch(err){db.exec('ROLLBACK');throw err}
   }catch(error){
    const s=getState();if(!s||!rosterOpen(s))return
    const old=saved()
    // Keep existing pool and prior review on a failed read.
    const safe=/^(Unexpected registration|Registration source|Registration CSV|Registration sheet|Empty registration)/.test(error.message)?error.message:'Registration sheet read failed; use manual CSV if needed'
    save({...old,status:'error',lastChecked:clock(),error:safe})
   }
  })()
  try{await inFlight}finally{inFlight=null}
  return review()
 }
 function mutate(body){
  requireValue(!inFlight,'Wait for registration sync to finish')
  db.exec('BEGIN IMMEDIATE')
  try{
   const s=getState()
   requireValue(s&&rosterOpen(s),'Registration review is locked')
   requireValue(body.version===s.version,'Auction changed; refresh and review again')
   const next=change(s,{kind:'lockRoster',version:s.version})
   audit.record(s,next,{kind:'lockRoster'})
   db.prepare('UPDATE room SET state=? WHERE id=1').run(JSON.stringify(next))
   db.exec('COMMIT')
   return {state:next,review:review()}
  }catch(err){db.exec('ROLLBACK');throw err}
 }
 async function handle(request){
  if(typeof key!=='string'||key.length<24||!sameKey(request.headers.get('Authorization'),'Bearer '+key))return json({error:'Auctioneer key required'},401)
  if(request.method==='GET')return json(review())
  if(request.method!=='POST')return json({error:'Method not allowed'},405)
  try{
   const body=await request.json()
   if(body.kind==='sync')return json(await sync())
   if(body.kind==='lock')return json(mutate(body))
   return json({error:'Unknown registration action'},400)
  }catch(err){return json({error:err.message},409)}
 }
 return {sync,handle,review}
}
