// Local-server-only read-only registration synchronization.
// No Google credentials, no form modification, no source ID in auction state.
import {timingSafeEqual} from 'node:crypto'
import {change,rosterOpen,csvRows,HPL3} from './docs/engine.js'
const normalize=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ')
const blankReview=()=>({status:'waiting',registrationCount:null,lastChecked:null,lastSuccessful:null,pending:[],addedCount:0,invalidCount:0,duplicateNames:[],missingExisting:[],error:null})
const MAX_BYTES=512000
const MAX_ROWS=500
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
function fail(message){throw Error(message)}
function requireValue(ok,message){if(!ok)fail(message)}
function sameKey(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false
 const x=Buffer.from(a),y=Buffer.from(b)
 return x.length===y.length&&timingSafeEqual(x,y)
}
export function registrationSource(sheetId,gid){
 requireValue(typeof sheetId==='string'&&/^[A-Za-z0-9_-]{20,100}$/.test(sheetId),'Invalid HPL_SHEET_ID')
 requireValue(typeof gid==='string'&&/^\d{1,12}$/.test(gid),'Invalid HPL_SHEET_GID')
 return 'https://docs.google.com/spreadsheets/d/'+sheetId+'/gviz/tq?gid='+gid+'&tqx=out:csv&tq=select%20B%2CD%2CF%2CG%2CH%2CI%2CJ%2CK%2CL%20where%20B%20is%20not%20null&headers=1'
}
function parseRegistrations(text){
 const {headers,rows}=csvRows(text)
 const prefix=['name','age','which dates','what is your primary playing role','preferred batting position','how would you rate your batting skill','bowling skill level','preferred bowling style','wicketkeeping ability']
 requireValue(headers.length===9&&prefix.every((p,i)=>normalize(headers[i]).startsWith(p)),'Unexpected registration sheet columns; use manual CSV while the source is checked')
 requireValue(rows.length<=MAX_ROWS,'Registration source exceeds supported size')
 const counts=new Map(),valid=[],invalidNames=new Set()
 let invalidCount=0
 for(const row of rows){
  const [raw,age,dates,role,position,bat,bowl,type,keeper]=row
  const name=String(raw??'').trim(),id=normalize(name)
  if(id)counts.set(id,(counts.get(id)||0)+1)
  const fields=[role,position,bat,bowl,type,keeper]
  if(row.length!==headers.length||!name||name.length>55||!role||!age||!Number.isInteger(Number(age))||Number(age)<16||fields.some(v=>typeof v!=='string'||v.length>100)){
   invalidCount++;if(id)invalidNames.add(id);continue
  }
  const days=['23','24','30','31'].filter(d=>new RegExp('\\b'+d+'\\s+(?:January|Jan)\\b','i').test(dates))
  valid.push({name,role,position,bat,bowl,type,keeper,base:HPL3.base,availability:days.join(' Jan, ')+(days.length?' Jan':'')||'None listed'})
 }
 const duplicateNames=[...counts].filter(([,n])=>n>1).map(([id])=>id)
 const eligible=valid.filter(p=>counts.get(normalize(p.name))===1&&!invalidNames.has(normalize(p.name)))
 return {registrationCount:rows.length,eligible,invalidCount,duplicateNames,seen:[...counts.keys()]}
}
async function fetchText(url,fetchImpl){
 const res=await fetchImpl(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{Accept:'text/csv'}})
 requireValue(res.ok,'Registration sheet unavailable or not readable; check access or use manual CSV')
 requireValue((res.headers.get('content-type')||'').toLowerCase().includes('csv'),'Registration sheet did not return CSV; check access or use manual CSV')
 const claimed=Number(res.headers.get('content-length')||0)
 requireValue(claimed<=MAX_BYTES,'Registration CSV too large')
 const reader=res.body?.getReader()
 requireValue(reader,'Empty registration response')
 let bytes=0
 const chunks=[]
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break
   bytes+=value.length;requireValue(bytes<=MAX_BYTES,'Registration CSV too large')
   chunks.push(value)
  }
 }finally{await reader.cancel().catch(()=>{})}
 return Buffer.concat(chunks).toString('utf8')
}
export function createRegistrationSync({db,sheetId,gid,key,fetchImpl=fetch,clock=()=>new Date().toISOString()}){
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

