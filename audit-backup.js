// Private durable audit outbox. No credentials are returned or stored in SQL.
const BOUNDARIES=['sold','unsold','allocate','resetRehearsal','undo','recall','setup']
const BATCH=50,MAX_BYTES=200000
export function validateBackupURL(value){
 if(typeof value!=='string'||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/.test(value))throw Error('Invalid backup configuration')
 return value
}
export async function postBackup(url,token,events,fetchImpl=(...args)=>globalThis.fetch(...args)){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000)
 try{
  let res=await fetchImpl(validateBackupURL(url),{method:'POST',redirect:'manual',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({token,events})})
  if([302,303].includes(res.status)){
   const loc=res.headers.get('location');let next
   try{next=new URL(loc)}catch{throw Error('Invalid backup response redirect')}
   if(next.origin!=='https://script.googleusercontent.com'||next.pathname!=='/macros/echo'||next.username||next.password||next.hash||!next.searchParams.has('user_content_key'))throw Error('Invalid backup response redirect')
   await res.body?.cancel().catch(()=>{})
   // Apps Script ContentService returns its response here. Never forward the token or event body.
   res=await fetchImpl(next.href,{method:'GET',redirect:'manual',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json'}})
  }
  if(!res.ok||!(res.headers.get('content-type')||'').toLowerCase().includes('json'))throw Error('Backup endpoint returned an invalid response')
  const reader=res.body?.getReader();if(!reader)throw Error('Invalid backup acknowledgement')
  let bytes=0,raw='',decoder=new TextDecoder()
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>16384)throw Error('Invalid backup acknowledgement');raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()}finally{await reader.cancel().catch(()=>{})}
  const data=JSON.parse(raw)
  if(data.ok!==true||data.lastId!==events.at(-1).id)throw Error('Backup did not acknowledge full batch')
  return data.lastId
 }finally{clearTimeout(timer)}
}
const backoff=n=>Math.min(300000,5000*2**Math.min(n-1,6))
export class AuditBackup{
 constructor(sql,env,{authorized=()=>false,clock=Date.now,fetchImpl=(...args)=>globalThis.fetch(...args)}={}){
  Object.assign(this,{sql,env,authorized,clock,fetchImpl});this.inFlight=null
  sql.exec('CREATE TABLE IF NOT EXISTS audit_backup (id INTEGER PRIMARY KEY, checkpoint INTEGER NOT NULL, target INTEGER NOT NULL, due_at INTEGER, attempts INTEGER NOT NULL, last_attempt TEXT, last_success TEXT, error TEXT)')
  sql.exec('INSERT OR IGNORE INTO audit_backup (id,checkpoint,target,due_at,attempts) VALUES (1,0,0,NULL,0)')
 }
 get configured(){return this.env.HPL_AUDIT_BACKUP_URL!==undefined||this.env.HPL_AUDIT_BACKUP_TOKEN!==undefined}
 get enabled(){try{validateBackupURL(this.env.HPL_AUDIT_BACKUP_URL);return this.authorized()&&typeof this.env.HPL_AUDIT_BACKUP_TOKEN==='string'&&this.env.HPL_AUDIT_BACKUP_TOKEN.length>=32&&this.env.HPL_AUDIT_BACKUP_TOKEN!==this.env.AUCTION_KEY&&this.env.HPL_AUDIT_BACKUP_TOKEN!==this.env.VIEWER_KEY&&this.env.HPL_AUDIT_BACKUP_TOKEN!==this.env.VIEWER_ACCESS_CODE}catch{return false}}
 state(){return this.sql.exec('SELECT * FROM audit_backup WHERE id=1').toArray()[0]}
 // The immutable audit table itself is the outbox; only the cursor changes.
 mark(kind){
  if(!this.configured||!BOUNDARIES.includes(kind))return
  const id=this.sql.exec('SELECT COALESCE(MAX(id),0) AS n FROM auction_audit').toArray()[0].n
  this.sql.exec('UPDATE audit_backup SET target=MAX(target,?),due_at=CASE WHEN checkpoint<? THEN COALESCE(due_at,?) ELSE due_at END WHERE id=1',id,id,this.clock()+100)
 }
 // Bootstrap when secrets were added after earlier actions. Never send incomplete bid-only tails.
 bootstrap(){
  if(!this.enabled)return
  const state=this.state()
  const id=this.sql.exec('SELECT COALESCE(MAX(id),0) AS n FROM auction_audit WHERE action IN (?,?,?,?,?,?,?)',...BOUNDARIES).toArray()[0].n
  if(id>state.target)this.sql.exec('UPDATE audit_backup SET target=?,due_at=COALESCE(due_at,?) WHERE id=1',id,this.clock()+100)
 }
 due(){const s=this.state();return this.enabled&&s.target>s.checkpoint?s.due_at??this.clock():null}
 status(){
  const s=this.state()
  return {status:!this.configured?'disabled':!this.enabled?'configuration required':s.target<=s.checkpoint?'up to date':this.inFlight?'sending':s.error?'retrying':'pending',checkpoint:s.checkpoint,target:s.target,pending:Math.max(0,s.target-s.checkpoint),lastSuccess:s.last_success,lastAttempt:s.last_attempt,nextRetry:this.due()?new Date(this.due()).toISOString():null,error:s.error}
 }
 async flush(){
  if(!this.enabled)return
  if(this.inFlight){await this.inFlight;return}
  const initial=this.state()
  if(initial.target<=initial.checkpoint)return
  this.inFlight=(async()=>{
   const raw=this.sql.exec('SELECT id,recorded_at,row_json FROM auction_audit WHERE id>? AND id<=? ORDER BY id LIMIT ?',initial.checkpoint,initial.target,BATCH).toArray()
   const events=[];let size=0
   for(const r of raw){const e={id:r.id,timestamp:r.recorded_at,...JSON.parse(r.row_json)},n=JSON.stringify(e).length*3;if(events.length&&size+n>MAX_BYTES)break;events.push(e);size+=n}
   if(!events.length)return
   const started=new Date(this.clock()).toISOString()
   this.sql.exec('UPDATE audit_backup SET last_attempt=? WHERE id=1',started)
   try{
    const ack=await postBackup(this.env.HPL_AUDIT_BACKUP_URL,this.env.HPL_AUDIT_BACKUP_TOKEN,events,this.fetchImpl)
    // Never regress the cursor, even if a new lot was accepted while sending.
    this.sql.exec('UPDATE audit_backup SET checkpoint=MAX(checkpoint,?),attempts=0,last_success=?,error=NULL,due_at=CASE WHEN target>? THEN ? ELSE NULL END WHERE id=1',ack,new Date(this.clock()).toISOString(),ack,this.clock()+100)
   }catch{
    // Endpoint errors, body content, URLs and tokens are deliberately not persisted.
    const attempts=this.state().attempts+1
    this.sql.exec('UPDATE audit_backup SET attempts=?,error=?,due_at=? WHERE id=1',attempts,'Independent backup not acknowledged; retry scheduled',this.clock()+backoff(attempts))
   }
  })()
  try{await this.inFlight}finally{this.inFlight=null}
 }
}
