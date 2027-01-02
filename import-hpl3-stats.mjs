// Import verified historical stats without resetting a private HPL #3 room.
// Database mode requires stopping the server for that DB first. API mode is loopback-only.
import {existsSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {check,change,readPastStatsCSV} from './docs/engine.js'
import {AuditLedger} from './audit-ledger.js'
let db,inTransaction=false
try{
 const args=process.argv.slice(2)
 check(args.length===4&&args.includes('--stats')&&((args.includes('--db')&&!args.includes('--url'))||(!args.includes('--db')&&args.includes('--url'))),'Usage: node import-hpl3-stats.mjs --stats private.csv --db existing.sqlite (server stopped) OR --stats private.csv --url http://127.0.0.1:8041/ (AUCTION_KEY env)')
 const arg=n=>args[args.indexOf(n)+1]
 const rows=readPastStatsCSV(readFileSync(arg('--stats'),'utf8'))
 let updated
 if(args.includes('--db')){
   const path=resolve(arg('--db'));check(existsSync(path),'Existing auction DB required')
   db=new DatabaseSync(path)
   db.exec('BEGIN IMMEDIATE');inTransaction=true
   const saved=db.prepare('SELECT state FROM room WHERE id=1').get()
   check(saved,'No configured auction found')
   const state=JSON.parse(saved.state)
   updated=change(state,{kind:'importPastStats',version:state.version,rows})
   new AuditLedger({exec(q,...args){const result=db.prepare(q).all(...args);return {toArray:()=>result}}}).record(state,updated,{kind:'importPastStats',rows})
   db.prepare('UPDATE room SET state=? WHERE id=1').run(JSON.stringify(updated))
   db.exec('COMMIT');inTransaction=false
   db.close();db=null
 }else{
   const url=new URL(arg('--url'))
   check(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&url.port,'Use an explicit loopback URL with configured port')
   const key=process.env.AUCTION_KEY
   check(typeof key==='string'&&key.length>=24,'Set AUCTION_KEY securely in your environment')
   const api=async data=>{
     const res=await fetch(new URL('/api/state',url),{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(data),redirect:'error'})
     if(!res.ok)throw Error(await res.text())
     return res.json()
   }
   // Read the version through the authorized login route even when viewer access is enabled.
   const state=await api({kind:'login'})
   updated=await api({kind:'importPastStats',version:state.version,rows})
 }
 console.log('Imported '+rows.length+' historical records. '+updated.pool.length+' auction players and '+updated.names.length+' teams retained. No names or keys printed.')
}catch(err){
 if(db){if(inTransaction)db.exec('ROLLBACK');db.close()}
 console.error(err.message);process.exitCode=1
}
