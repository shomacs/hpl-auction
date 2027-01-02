import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {teams} from '../docs/engine.js'
test('private CLI creates a fresh database with exact team mapping, ignores private fields, refuses overwrite',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'hpl3-configure-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const roster=join(dir,'private.csv'),dbPath=join(dir,'room.sqlite')
 const csv=['Player,Auction status,Primary role,23 Jan,24 Jan,30 Jan,31 Jan,CricHeroes profile,Captain Team',
 ...teams.map((t,i)=>'Captain '+i+',Captain,Batter,Yes,Yes,Yes,Yes,private-link,'+t),
 ...Array.from({length:36},(_,i)=>'Player '+i+',Auction pool,Batter,Yes,No,Yes,Yes,private-link,')].join('\n')
 await writeFile(roster,csv)
 const args=['configure-hpl3.mjs','--roster',roster,'--db',dbPath]
 const out=execFileSync(process.execPath,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']})
 assert.match(out,/36 auction players/)
 assert.doesNotMatch(out,/Captain [0-3]/)
 const db=new DatabaseSync(dbPath,{readOnly:true})
 const state=JSON.parse(db.prepare('SELECT state FROM room').get().state)
 db.close()
 assert.deepEqual(state.names,teams);assert.deepEqual(state.captains,['Captain 0','Captain 1','Captain 2','Captain 3'])
 assert.equal(state.pool.length,36);assert.equal(state.bids.length,0);assert.equal(state.results.length,0)
 assert.equal(state.pool[0].availability,'23 Jan, 30 Jan, 31 Jan')
 assert.doesNotMatch(JSON.stringify(state),/private-link/)
 const before=await readFile(dbPath)
 assert.throws(()=>execFileSync(process.execPath,args,{stdio:'pipe'}),/Database already exists/)
 assert.deepEqual(await readFile(dbPath),before)
})

