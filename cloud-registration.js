// Cloudflare Durable Object registration sync. The source is fixed, secrets server-side.
import {change,rosterOpen} from './docs/engine.js'
import {registrationSource,parseRegistrations,fetchText,normalize,blankReview} from './registration-source.js'
const INTERVAL=300000
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const known=s=>new Set([...(s?.pool||[]).map(p=>p.name),...(s?.captains||[])].map(normalize))
const safeError=(e,stage)=>{
 const message=String(e?.message||'')
 if(/^(Unexpected registration|Registration source|Registration CSV|Registration sheet|Empty registration)/.test(message))return message
 const kind=/illegal invocation|incompatible receiver/i.test(message)?'runtime binding':/redirect/i.test(message)?'unexpected redirect':/cache/i.test(message)?'cache option':/timeout|aborted/i.test(message)?'timeout':/sql|sqlite|transaction/i.test(message)?'database transaction':/network|fetch|connect|dns/i.test(message)?'network':e?.name==='TypeError'?'runtime type error':'unexpected error'
 return 'Registration '+stage+' failed ('+kind+'); use manual CSV if needed'
}
export const cloudRegistrationConfigured=env=>!env.LOCAL_ONLY&&(env.HPL_SHEET_ID!==undefined||env.HPL_SHEET_GID!==undefined)
export class CloudRegistration {
 constructor(storage,env,{getState,writeState,broadcast,authorized,fetchImpl=(url,opts)=>fetch(url,opts),clock=Date.now}){
  Object.assign(this,{storage,env,getState,writeState,broadcast,authorized,fetchImpl,clock})
  this.sql=storage.sql
  this.sql.exec('CREATE TABLE IF NOT EXISTS registration_review (id INTEGER PRIMARY KEY, snapshot TEXT)')
  this.inFlight=null
 }
 get enabled(){return cloudRegistrationConfigured(this.env)&&this.authorized()}
 source(){
  return registrationSource(this.env.HPL_SHEET_ID,this.env.HPL_SHEET_GID)
 }
 saved(){const row=this.sql.exec('SELECT snapshot FROM registration_review WHERE id=1').toArray()[0];return row?JSON.parse(row.snapshot):blankReview()}
 save(review){this.sql.exec('INSERT OR REPLACE INTO registration_review VALUES (1,?)',JSON.stringify(review))}
 review(){
  const s=this.getState(),prev=this.saved(),current=known(s)
  let configurationError
  try{this.source()}catch(e){configurationError=e.message}
  return {...prev,pending:[],rosterTotal:current.size,auctionPool:s?.pool.length||0,captains:s?.captains?.length||0,locked:!s||!rosterOpen(s),
    status:configurationError?'error':!s||!rosterOpen(s)?'locked':this.inFlight?'syncing':prev.status,error:configurationError||prev.error}
 }
 async stop(){if(this.storage.deleteAlarm)await this.storage.deleteAlarm()}
 async ensureAlarm(delay=INTERVAL){
  if(!this.enabled||!rosterOpen(this.getState()||{})){await this.stop();return}
  try{this.source()}catch{await this.stop();return}
  if(!this.storage.setAlarm)return
  if(await this.storage.getAlarm()===null)await this.storage.setAlarm(this.clock()+delay)
 }
 async onStateChange(state,kind){
  const current=this.getState()
  if(!this.enabled||!current||!rosterOpen(current)){await this.stop();return}
  if(current.version!==state.version)return
  // A new room should read fresh immediately, independent of the old review timestamp.
  if(kind==='setup'||kind==='resetRehearsal'){this.save(blankReview());await this.stop();await this.ensureAlarm(1000)}
 }
 async sync(){
  if(!this.enabled||!rosterOpen(this.getState()||{}))return this.review()
  if(this.inFlight){await this.inFlight;return this.review()}
  let source
  try{source=this.source()}catch{await this.stop();return this.review()}
  this.inFlight=(async()=>{
    const initial=this.getState()
    let stage='source read'
    try{
      const text=await fetchText(source,this.fetchImpl)
      stage='CSV validation'
      const parsed=parseRegistrations(text)
      stage='review save'
      // Never apply a response that raced a different room, a bid, a lock, or a competing roster update.
      let next
      this.storage.transactionSync(()=>{
        const s=this.getState()
        if(!this.enabled||!s||!rosterOpen(s)||s.version!==initial.version)return
        const current=known(s),seen=new Set(parsed.seen)
        const missingExisting=[...current].filter(n=>!seen.has(n))
        const additions=parsed.eligible.filter(p=>!current.has(normalize(p.name)))
        if(additions.length){next=change(s,{kind:'addPlayers',version:s.version,players:additions});this.writeState(next,s,{kind:'registrationSync'})}
        this.save({status:'ready',registrationCount:parsed.registrationCount,lastChecked:new Date(this.clock()).toISOString(),lastSuccessful:new Date(this.clock()).toISOString(),pending:[],addedCount:additions.length,invalidCount:parsed.invalidCount,duplicateNames:parsed.duplicateNames,missingExisting,error:null})
      })
      if(next){stage='state broadcast';await this.broadcast(next)}
    }catch(e){
      const s=this.getState()
      if(s&&rosterOpen(s)&&s.version===initial.version&&this.enabled)this.save({...this.saved(),status:'error',lastChecked:new Date(this.clock()).toISOString(),error:safeError(e,stage)})
    }
  })()
  try{await this.inFlight}finally{this.inFlight=null}
  return this.review()
 }
 async alarm(){
  if(!this.enabled||!rosterOpen(this.getState()||{})){await this.stop();return}
  try{await this.sync()}finally{
    // Alarms run at least once; replace any pending schedule only if the room remains open.
    await this.stop();await this.ensureAlarm()
  }
 }
 async handle(req){
  if(!this.enabled)return json({error:'Registration sync is not configured securely'},503)
  if(req.method==='GET'){
    // Re-opened auctioneer UI bootstraps alarms after deployment/secret changes.
    const old=this.saved()
    if(rosterOpen(this.getState()||{})&&(!old.lastChecked||this.clock()-Date.parse(old.lastChecked)>=INTERVAL))await this.sync()
    await this.ensureAlarm()
    return json(this.review())
  }
  if(req.method!=='POST')return json({error:'Method not allowed'},405)
  try{
    const body=await req.json()
    if(body.kind==='sync'){const result=await this.sync();await this.ensureAlarm();return json(result)}
    if(body.kind==='lock'){
      let next
      this.storage.transactionSync(()=>{
        const s=this.getState()
        if(!s||!rosterOpen(s))throw Error('Registrations are locked')
        if(body.version!==s.version)throw Error('Auction changed; refresh and review again')
        next=change(s,{kind:'lockRoster',version:s.version})
        this.writeState(next,s,{kind:'lockRoster'})
      })
      await this.stop()
      await this.broadcast(next)
      return json({state:next,review:this.review()})
    }
    return json({error:'Unknown registration action'},400)
  }catch(e){return json({error:e.message==='Registrations are locked'||e.message==='Auction changed; refresh and review again'?e.message:'Registration action failed'},409)}
 }
}
