// Configure a brand-new local HPL3 SQLite database before the server starts.
// Do not use this to overwrite an existing auction.
import {readFileSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {check,change,sample,readCSV,csvRows,teams,HPL3} from './docs/engine.js'
let db,created=false,dbPath
try{
 const args=process.argv.slice(2)
 check(args.length===4&&args.includes('--roster')&&args.includes('--db'),'Usage: node configure-hpl3.mjs --roster path/to/private-roster.csv --db path/to/new.sqlite')
 const arg=n=>args[args.indexOf(n)+1]
 const raw=readFileSync(arg('--roster'),'utf8')
 dbPath=resolve(arg('--db'))
 const {headers,rows}=csvRows(raw)
 const required=['Player','Auction status','Primary role','Captain Team']
 for(const h of required)check(headers.includes(h),'Missing roster column: '+h)
 const get=(r,h)=>r[headers.indexOf(h)]||''
 for(const r of rows)check(r.length===headers.length,'Invalid roster row')
 const captainRows=rows.filter(r=>get(r,'Auction status').trim().toLowerCase()==='captain')
 check(captainRows.length===4,'Roster must identify exactly four captains')
 const captains=teams.map(t=>{
   const matches=captainRows.filter(r=>get(r,'Captain Team').trim()===t)
   check(matches.length===1,'Exactly one captain must be assigned to each existing team')
   return get(matches[0],'Player').trim()
 })
 const players=readCSV(raw,'hpl3')
 const initial=sample()
 const state=change(initial,{kind:'setup',version:initial.version,season:'hpl3',names:teams,captains,budget:HPL3.purse,players})
 // Create exclusively with owner-read/write mode; never overwrite a DB.
 const fd=openSync(dbPath,'wx',0o600);closeSync(fd);created=true
 db=new DatabaseSync(dbPath)
 db.exec('CREATE TABLE room (id INTEGER PRIMARY KEY, state TEXT)')
 db.prepare('INSERT INTO room VALUES (1, ?)').run(JSON.stringify(state))
 db.close(); db=null;created=false
 console.log('Configured private HPL #3 room with '+players.length+' auction players, four captains and '+Math.floor(players.length/4)+' picks per team. No names or credentials printed.')
}catch(err){
 if(db)db.close()
 if(created&&dbPath)unlinkSync(dbPath)
 console.error(err.code==='EEXIST'?'Database already exists. Choose a new database path; existing auction is untouched.':err.message)
 process.exitCode=1
}

