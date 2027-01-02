import test from 'node:test'
import assert from 'node:assert/strict'
import {change,sample,balance,nextBid,maxBid,slotsRemaining,canBid,rosterOpen,targetSlots,readPastStatsCSV} from '../docs/engine.js'
const apply=(s,kind,data={})=>change(s,{version:s.version,kind,...data})
const pool=Array.from({length:36},(_,i)=>({name:'Synthetic player '+i,role:'All-rounder',base:333333,availability:'23 Jan'}))
const start=(extra={})=>apply(sample(),'setup',{season:'hpl3',names:['A','B','C','D'],budget:10000000,players:pool,...extra})
const bid=(s,team,price=nextBid(s))=>apply(s,'bid',{team,price})
function sellAt(s,price,winner){
 while(nextBid(s)<=price){
  const n=nextBid(s),t=n===price?winner:(s.bids.at(-1)?.team===0?1:0)
  // Use either of the other captains if necessary; avoid placing winner's previous bid.
  let bidder=t
  if(n===price&&s.bids.at(-1)?.team===winner)throw Error('Invalid test bidder sequence')
  if(n!==price&&n+(n<1000000?100000:n<3000000?200000:500000)===price&&bidder===winner)bidder=[0,1,2,3].find(x=>x!==winner&&x!==s.bids.at(-1)?.team&&canBid(s,x,n))
  if(!canBid(s,bidder,n))bidder=[0,1,2,3].find(x=>canBid(s,x,n)&&(n===price?x===winner:x!==winner||n+(n<1000000?100000:n<3000000?200000:500000)!==price))
  s=bid(s,bidder,n)
 }
 return apply(s,'sold')
}
test('HPL3 setup validates team count, roster count, purse and common base',()=>{
 const s=start()
 assert.equal(s.pool.length,36); assert.equal(s.pool[0].base,100000)
 assert.equal(maxBid(s,0),9000000); assert.equal(slotsRemaining(s,0),9)
 assert.equal(s.pool[0].availability,'23 Jan')
 assert.throws(()=>start({names:['A','B','C']}),/4 teams/)
 assert.throws(()=>start({players:pool.slice(1)}),/36 auction players/)
 assert.throws(()=>start({budget:5000000}),/1 crore/)
 assert.throws(()=>start({players:[...pool.slice(0,35),pool[0]]}),/duplicate names/)
})
test('tier boundaries require exact bids, and 95 lakh is never accepted',()=>{
 let s=start(), seen=[]
 while(nextBid(s)<=9000000){
  const n=nextBid(s); seen.push(n)
  if(n===1000000||n===3000000)assert.throws(()=>bid(s,3,n+100000),/exact/)
  s=bid(s,s.bids.length%2,n)
 }
 assert.ok(seen.includes(1000000)&&seen.includes(1200000)&&!seen.includes(1100000))
 assert.ok(seen.includes(3000000)&&seen.includes(3500000)&&!seen.includes(3200000))
 assert.equal(nextBid(s),9500000)
 assert.throws(()=>bid(s,2),/cap/)
 assert.ok(!canBid(s,2))
 s=apply(s,'sold')
 assert.equal(balance(s,s.results[0].team),1000000)
})
test('after three 30L purchases, cap fourth at 5L, not 10L and validate sale',()=>{
 let s=start()
 for(let i=0;i<3;i++)s=sellAt(s,3000000,0)
 assert.equal(balance(s,0),1000000)
 assert.equal(slotsRemaining(s,0),6)
 assert.equal(maxBid(s,0),500000)
 for(let i=1;i<=5;i++)s=bid(s,i%2?1:2)
 assert.equal(nextBid(s),600000)
 assert.ok(!canBid(s,0))
 assert.throws(()=>bid(s,0),/reserve/)
 assert.throws(()=>bid(s,0,1000000),/exact/)
 const tampered={...s,bids:[...s.bids,{team:0,price:600000}]}
 assert.throws(()=>apply(tampered,'sold'),/limit/)
})
test('full squads cannot bid; two passes and rotation allocate all players at base',()=>{
 let s=start()
 for(let i=0;i<9;i++)s=apply(bid(s,0),'sold')
 assert.equal(slotsRemaining(s,0),0)
 assert.throws(()=>bid(s,0),/Squad is full/)
 s=apply(s,'unsold')
 assert.throws(()=>apply(s,'recall'),/Complete this auction round/)
 assert.throws(()=>apply(s,'allocate',{order:[0,1,2,3]}),/both auction passes/)
 while(s.queue.length)s=apply(s,'unsold')
 s=apply(s,'recall')
 assert.equal(s.round,2)
 while(s.queue.length)s=apply(s,'unsold')
 assert.throws(()=>apply(s,'recall'),/Second pass/)
 assert.throws(()=>apply(s,'allocate',{order:[0,1,2,2]}),/rotation/)
 s=apply(s,'allocate',{order:[0,1,2,3]})
 assert.equal(s.results.length,36)
 assert.equal(new Set(s.results.map(r=>r.id)).size,36)
 assert.deepEqual(s.names.map((_,t)=>slotsRemaining(s,t)),[0,0,0,0])
 assert.deepEqual(s.names.map((_,t)=>balance(s,t)),[9100000,9100000,9100000,9100000])
 assert.ok(s.results.every(r=>r.team!==null&&r.price===100000))
 const undo=apply(s,'undo')
 assert.equal(slotsRemaining(undo,s.results[0].team),1)
 assert.equal(balance(undo,s.results[0].team),9200000)
})
test('rotation can complete all squads even after captain spends 90L on first pick',()=>{
 let s=sellAt(start(),9000000,0)
 while(s.queue.length)s=apply(s,'unsold')
 s=apply(s,'recall')
 while(s.queue.length)s=apply(s,'unsold')
 s=apply(s,'allocate',{order:[2,3,0,1]})
 assert.deepEqual(s.names.map((_,t)=>slotsRemaining(s,t)),[0,0,0,0])
 assert.equal(balance(s,0),200000)
 assert.equal(new Set(s.results.map(r=>r.id)).size,36)
})

test('captain mapping is optional and explicit',()=>{
 assert.deepEqual(start().captains,[])
 const captains=['A Person','B Person','C Person','D Person']
 assert.deepEqual(start({captains}).captains,captains)
 assert.throws(()=>start({captains:['A Person']}),/four distinct captains/)
 assert.throws(()=>start({captains:['Synthetic player 0',...captains.slice(1)]}),/Exclude captains/)
})

test('additional registrations preserve equal squads and dynamically reserve each extra slot',()=>{
 let s=start()
 const more=Array.from({length:4},(_,i)=>({name:'Additional '+i,role:'Bowler',base:100000}))
 assert.ok(rosterOpen(s))
 assert.equal(apply(s,'addPlayers',{players:more.slice(1)}).pool.length,39)
 assert.throws(()=>apply(s,'addPlayers',{players:[...more.slice(1),pool[0]]}),/duplicate/)
 s=apply(s,'addPlayers',{players:more})
 assert.equal(s.pool.length,40);assert.equal(targetSlots(s),10)
 assert.deepEqual(s.names.map((_,i)=>slotsRemaining(s,i)),[10,10,10,10])
 assert.equal(s.queue.length,40)
 s=apply(bid(s,0),'back')
 assert.ok(!rosterOpen(s))
 assert.throws(()=>apply(s,'addPlayers',{players:more}),/before the auction starts/)
 s=apply(s,'unsold');while(s.queue.length)s=apply(s,'unsold')
 s=apply(s,'recall');while(s.queue.length)s=apply(s,'unsold')
 s=apply(s,'allocate',{order:[0,1,2,3]})
 assert.equal(s.results.length,40); assert.deepEqual(s.names.map((_,i)=>slotsRemaining(s,i)),[0,0,0,0])
})

test('valid form answers longer than 30 characters are retained',()=>{
 const keeper='Yes, comfortable keeping wickets'
 assert.equal(keeper.length,32)
 const s=start({players:[{...pool[0],keeper},...pool.slice(1)]})
 assert.equal(s.pool[0].keeper,keeper)
})

test('optional past statistics import only exact registered names, no invented fields, before start',()=>{
 let s=start()
 const csv='Player,Season,Matches,Runs,Wickets,Batting Average,Strike Rate,Bowling Economy,Private Field\nSynthetic player 0,2024,7,123,0,17.5,142.2,,private'
 const rows=readPastStatsCSV(csv)
 s=apply(s,'importPastStats',{rows})
 assert.deepEqual(s.pool[0].pastStats,{season:'2024',matches:7,runs:123,wickets:0,average:17.5,strikeRate:142.2})
 assert.equal(s.pool[1].pastStats,undefined)
 assert.doesNotMatch(JSON.stringify(s.pool[0]),/private/)
 assert.throws(()=>apply(s,'importPastStats',{rows:[{name:'Unregistered player',stats:{matches:1}}]}),/unregistered/)
 assert.throws(()=>apply(s,'importPastStats',{rows:[rows[0],rows[0]]}),/Duplicate/)
 assert.throws(()=>readPastStatsCSV('Player,Matches\nSynthetic player 0,2.5'),/whole number/)
 assert.throws(()=>readPastStatsCSV('Player,Runs\nSynthetic player 0,unknown'),/Invalid historical/)
 s=bid(s,0)
 assert.throws(()=>apply(s,'importPastStats',{rows}),/before the auction starts/)
})

test('42 total: all 38 eligible enter auction, 9 per team, surplus unsold, reversible final sale',()=>{
 const extra=Array.from({length:2},(_,i)=>({name:'Extra '+i,role:'Bowler',base:100000}))
 let s=apply(start(),'addPlayers',{players:extra})
 assert.equal(s.pool.length,38);assert.equal(s.queue.length,38);assert.equal(targetSlots(s),9)
 for(let i=0;i<36;i++)s=apply(bid(s,i%4),'sold')
 assert.equal(s.queue.length,0);assert.equal(s.results.filter(r=>r.team===null).length,2)
 assert.deepEqual(s.names.map((_,i)=>slotsRemaining(s,i)),[0,0,0,0])
 assert.throws(()=>apply(s,'recall'),/full/)
 assert.equal(new Set(s.results.map(r=>r.id)).size,38)
 s=apply(s,'undo');assert.equal(s.queue.length,3);assert.equal(s.results.length,35)
 s=apply(bid(s,3),'sold');assert.equal(s.queue.length,0);assert.equal(s.results.filter(r=>r.team===null).length,2)
})
test('surplus after two passes: fill exactly 36 slots, retain two replacement players',()=>{
 let s=start({players:[...pool,{name:'Extra 1',role:'Bowler'},{name:'Extra 2',role:'Bowler'}]})
 while(s.queue.length)s=apply(s,'unsold')
 s=apply(s,'recall');while(s.queue.length)s=apply(s,'unsold')
 const playerOrder=s.results.map(r=>r.id)
 assert.throws(()=>apply(s,'allocate',{order:[0,1,2,3],playerOrder:[0]}),/draw/)
 s=apply(s,'allocate',{order:[0,1,2,3],playerOrder})
 assert.equal(s.results.length,38);assert.equal(s.results.filter(r=>r.team===null).length,2)
 assert.deepEqual(s.names.map((_,i)=>slotsRemaining(s,i)),[0,0,0,0])
 assert.equal(new Set(s.results.map(r=>r.id)).size,38)
})

