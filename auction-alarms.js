// One Durable Object alarm multiplexes independent registration and audit-backup schedules.
export class AuctionAlarms{
 constructor(storage,backup,clock=Date.now){
  Object.assign(this,{storage,backup,clock});this.sql=storage.sql
  this.sql.exec('CREATE TABLE IF NOT EXISTS auction_schedule (name TEXT PRIMARY KEY, due_at INTEGER NOT NULL)')
 }
 registrationDue(){return this.sql.exec("SELECT due_at FROM auction_schedule WHERE name='registration'").toArray()[0]?.due_at??null}
 registrationStorage(){
  return {sql:this.sql,transactionSync:fn=>this.storage.transactionSync(fn),
   getAlarm:async()=>this.registrationDue(),
   setAlarm:async at=>{this.sql.exec("INSERT OR REPLACE INTO auction_schedule VALUES ('registration',?)",Number(at));await this.refresh()},
   deleteAlarm:async()=>{this.sql.exec("DELETE FROM auction_schedule WHERE name='registration'");await this.refresh()}}
 }
 due(){return [this.registrationDue(),this.backup?.due()??null].filter(x=>x!==null)}
 async refresh(){
  if(!this.storage.setAlarm)return
  const times=this.due(),next=times.length?Math.min(...times):null,current=await this.storage.getAlarm()
  if(next===null){if(current!==null)await this.storage.deleteAlarm()}
  else if(current!==next)await this.storage.setAlarm(next)
 }
 async alarm(registration){
  const times=this.due();if(!times.length){if(registration?.enabled)await registration.alarm();await this.refresh();return}
  // Actual alarm fires at the earliest persisted deadline. Never lose the other task.
  const time=Math.max(this.clock(),Math.min(...times))
  try{
   const backupAt=this.backup?.due()
   if(backupAt!=null&&backupAt<=time)await this.backup.flush()
   const regAt=this.registrationDue()
   if(regAt!==null&&regAt<=time){this.sql.exec("DELETE FROM auction_schedule WHERE name='registration'");if(registration)await registration.alarm()}
  }finally{await this.refresh()}
 }
}
