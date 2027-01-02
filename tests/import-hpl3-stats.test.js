import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {change,sample,teams} from '../docs/engine.js'
test('offline stats CLI merges records and captain stats without resetting a configured room',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'hpl3-stats-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 const dbPath=join(dir,'room.sqlite'),statsPath=join(dir,'private.csv')
 const init=sample(),players=Array.from({length:36},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:100000}))
 const initial=change(init,{kind:'setup',version:init.version,season:'hpl3',names:teams,captains:['C1','C2','C3','C4'],budget:10000000,players})
 let state=change(initial,{kind:'pick',id:5,version:initial.version})
 const db=new DatabaseSync(dbPath)
 db.exec('CREATE TABLE room (id INTEGER PRIMARY KEY, state TEXT)')
 db.prepare('INSERT INTO room VALUES (1, ?)').run(JSON.stringify(state));db.close()
 await writeFile(statsPath,'Player,Season,Matches,Runs,Highest,Wickets,Bowling Overs,Best Wickets,Economy,MVP Points,MVP Rank\nSynthetic 0,HPL Season 1,3,42,42*,2,6.4,2/12,4.5,1.5,2\nSynthetic 0,Other competition,2,5,5,0,0,0,0,-1,3\nC1,HPL Season 1,4,11,11,0,,,,,')
 const args=['import-hpl3-stats.mjs','--stats',statsPath,'--db',dbPath]
 const out=execFileSync(process.execPath,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']})
 assert.match(out,/Imported 3 historical records/)
 const read=()=>{const d=new DatabaseSync(dbPath,{readOnly:true});const result=JSON.parse(d.prepare('SELECT state FROM room').get().state);d.close();return result}
 const updated=read()
 assert.deepEqual(updated.names,state.names);assert.deepEqual(updated.captains,state.captains);assert.deepEqual(updated.queue,state.queue)
 assert.equal(updated.pool.length,state.pool.length);assert.equal(updated.budget,state.budget)
 assert.equal(updated.version,state.version+1);assert.deepEqual(updated.bids,state.bids);assert.deepEqual(updated.results,state.results)
 const records=updated.pool[0].pastRecords
 assert.equal(records.length,2);assert.equal(records[0].highest,'42*');assert.equal(records[0].bowlingOvers,'6.4');assert.equal(records[0].bestWickets,'2/12')
 assert.equal(records[1].mvpPoints,-1);assert.equal(records[1].wickets,0)
 assert.equal(updated.captainPastStats[0].runs,11);assert.equal(updated.pool[1].pastStats,undefined)
 // Update only the first competition, other remains unchanged.
 await writeFile(statsPath,'Player,Season,Runs\nSynthetic 0,HPL Season 1,50')
 execFileSync(process.execPath,args,{stdio:'pipe'})
 assert.equal(read().pool[0].pastRecords[0].runs,50);assert.equal(read().pool[0].pastRecords[1].runs,5)
 // Reject unknown names atomically, preserving existing records.
 assert.equal(read().pool[0].pastRecords[0].highest,'42*')
 await writeFile(statsPath,'Player,Season,Fours,Sixes,Balls Faced\nSynthetic 0,HPL Season 1,4,2,23')
 execFileSync(process.execPath,args,{stdio:'pipe'})
 const boundaries=read().pool[0].pastRecords[0]
 assert.equal(boundaries.fours,4);assert.equal(boundaries.sixes,2);assert.equal(boundaries.ballsFaced,23);assert.equal(boundaries.runs,50)
 const before=read()
 await writeFile(statsPath,'Player,Season,Runs\nUnregistered,HPL Season 1,10')
 assert.throws(()=>execFileSync(process.execPath,args,{stdio:'pipe'}),/unregistered/)
 assert.deepEqual(read(),before)
})

