import {balance} from './docs/engine.js'
function summary(s){
 const lead=s.bids.at(-1)
 return {lot:s.pool[s.queue[0]]?.name??null,leader:lead?s.names[lead.team]:null,bid:lead?.price??null,round:s.round,remaining:s.queue.length,sold:s.results.filter(r=>r.team!==null).length,unsold:s.results.filter(r=>r.team===null).length,roster:s.pool.length+(s.captains?.length||0),purses:s.names.map((team,i)=>({team,remaining:balance(s,i)})),locked:!!(s.rosterLocked||s.started)}
}
function resultRows(s){return new Map(s.results.map(r=>[r.id,{player:s.pool[r.id]?.name,team:r.team===null?null:s.names[r.team],price:r.price,automatic:!!r.autoUnallocated}]))}
export function describeAction(before,after,action,run){
 const kind=action.kind,p=summary(before),n=summary(after),changes=[]
 const b=resultRows(before),a=resultRows(after)
 for(const [id,x] of b)if(!a.has(id)||JSON.stringify(a.get(id))!==JSON.stringify(x))changes.push({change:'removed',...x})
 for(const [id,x] of a)if(!b.has(id)||JSON.stringify(b.get(id))!==JSON.stringify(x))changes.push({change:'recorded',...x})
 const priorBid=before.bids.at(-1),newBid=after.bids.at(-1)
 let player=p.lot,team=null,amount=null,outcome='Accepted'
 if(kind==='bid'){team=after.names[newBid.team];amount=newBid.price;outcome='Bid accepted'}
 else if(kind==='back'){team=before.names[priorBid.team];amount=priorBid.price;outcome='Bid reversed'}
 else if(kind==='sold'){team=before.names[priorBid.team];amount=priorBid.price;outcome='Sold'}
 else if(kind==='unsold'){outcome='Unsold'}
 else if(kind==='undo'){const removed=changes.find(r=>r.change==='removed'&&!r.automatic)||changes.find(r=>r.change==='removed');player=removed?.player??n.lot;team=removed?.team??null;amount=removed?.price??null;outcome='Result reversed'}
 else if(kind==='pick'){player=n.lot;outcome='Player selected'}
 else if(kind==='recall'){player=null;outcome='Unsold players recalled'}
 else if(kind==='allocate'){player=null;outcome='Remaining squads allocated'}
 else if(kind==='resetRehearsal'){player=null;outcome='Rehearsal reset; previous run retained'}
 else if(kind==='setup'){player=null;outcome='New auction configured'}
 else if(kind==='addPlayers'||kind==='registrationSync'){player=null;outcome='Roster expanded'}
 else if(kind==='importPastStats'){player=null;outcome='Past statistics imported'}
 else if(kind==='lockRoster'){player=null;outcome='Roster locked'}
 const teamIndex=team!==null?after.names.indexOf(team):-1
 const priorIndex=team!==null?before.names.indexOf(team):-1
 const rosterAdded=after.pool.filter(x=>!before.pool.some(y=>x.name===y.name)).map(x=>x.name)
 const details={before:p,after:n,changes,...(rosterAdded.length?{rosterAdded}:{}),...(kind==='importPastStats'?{statistics:action.rows.map(r=>({player:r.name,competition:r.stats?.season??null}))}:{}),...(kind==='allocate'?{teamOrder:action.order?.map(i=>after.names[i]),playerOrder:action.playerOrder?.map(i=>after.pool[i]?.name)}:{}),...(kind==='setup'?{captains:after.captains,roster:after.pool.map(p=>p.name)}:{})}
 return {run,version:after.version,action:kind,player,team,amount,purseBefore:priorIndex>=0?balance(before,priorIndex):null,purseAfter:teamIndex>=0?balance(after,teamIndex):null,outcome,details}
}
export class AuditLedger{
 constructor(sql,clock=()=>new Date().toISOString()){
  this.sql=sql;this.clock=clock
  sql.exec('CREATE TABLE IF NOT EXISTS auction_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, run INTEGER NOT NULL, recorded_at TEXT NOT NULL, action TEXT NOT NULL, row_json TEXT NOT NULL)')
  sql.exec('CREATE INDEX IF NOT EXISTS audit_run_id ON auction_audit(run,id)')
  sql.exec('CREATE INDEX IF NOT EXISTS audit_action_id ON auction_audit(action,id)')
 }
 record(before,after,action){
  const last=this.sql.exec('SELECT run FROM auction_audit ORDER BY id DESC LIMIT 1').toArray()[0]
  const previousRun=last?.run??1
  const run=action.kind==='resetRehearsal'||action.kind==='setup'&&last?previousRun+1:previousRun
  const row=describeAction(before,after,action,run)
  const timestamp=this.clock()
  this.sql.exec('INSERT INTO auction_audit (run,recorded_at,action,row_json) VALUES (?,?,?,?)',run,timestamp,action.kind,JSON.stringify(row))
 }
 page({before=Number.MAX_SAFE_INTEGER,limit=100,run=null,action=null}={}){
  if(!Number.isSafeInteger(before)||before<1||!Number.isSafeInteger(limit)||limit<1||limit>200)throw Error('Invalid audit cursor')
  const filters=[],args=[]
  if(run!==null){if(!Number.isSafeInteger(run)||run<1)throw Error('Invalid audit run');filters.push('run=?');args.push(run)}
  if(action!==null){if(!/^[a-zA-Z]{1,40}$/.test(action))throw Error('Invalid audit action');filters.push('action=?');args.push(action)}
  const where=filters.length?' AND '+filters.join(' AND '):''
  const rows=this.sql.exec('SELECT id,recorded_at,row_json FROM auction_audit WHERE id<?'+where+' ORDER BY id DESC LIMIT ?',before,...args,limit+1).toArray()
  const hasMore=rows.length>limit,shown=rows.slice(0,limit).map(r=>({id:r.id,timestamp:r.recorded_at,...JSON.parse(r.row_json)}))
  const total=this.sql.exec('SELECT COALESCE(MAX(id),0) AS n FROM auction_audit').toArray()[0].n
  const matching=filters.length?this.sql.exec('SELECT COUNT(*) AS n FROM auction_audit WHERE 1=1'+where,...args).toArray()[0].n:total
  return {events:shown,nextBefore:hasMore?shown.at(-1).id:null,total,matching}
 }
}
