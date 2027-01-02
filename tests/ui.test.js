import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import fs from 'node:fs'

test('standalone app renders, imports only allowed columns and completes a sale',async()=>{
  const app={},dialog={close(){}}
  const saved=new Map()
  const ctx=vm.createContext({
    console,structuredClone, location:{protocol:'file:'},
    document:{querySelector:q=>q==='#app'?app:dialog,addEventListener(){}},
    window:{addEventListener(){}},localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},
    setTimeout(){},clearTimeout(){}
  })
  const html=fs.readFileSync('HPL-Auction.html','utf8')
  vm.runInContext(html.split('<script type="module">')[1].split('</script>')[0],ctx)
  assert.match(app.innerHTML,/₹1 Cr/)
  const csv=fs.readFileSync(process.env.ROSTER||'example.csv','utf8')
  const players=ctx.readCSV(csv)
  assert.ok(players.length)
  assert.ok(players.every(p=>Object.keys(p).length===8&&!('Age' in p)))
  await ctx.act('setup',{names:['A','B'],budget:10000000,players})
  assert.match(app.innerHTML,/0 \/ /)
  await ctx.act('bid',{team:0,price:500000})
  assert.match(app.innerHTML,/Leading team/)
  await ctx.act('sold')
  assert.match(app.innerHTML,/₹95 L/)
  for(const page of ['players','teams','history','room']){
    vm.runInContext('page="'+page+'";render()',ctx)
    assert.ok(app.innerHTML.includes('Horizon'))
  }
  console.log('Players imported:',players.length)
})

// Exercise the rebuilt offline page, including the exact CSV export shape in HPL #3.
test('standalone HPL #3 imports captain sheet, shows the next bid and rejects unaffordable bidders',async()=>{
  const app={},dialog={close(){}}
  const saved=new Map()
  const ctx=vm.createContext({console,structuredClone, location:{protocol:'file:'},
    document:{querySelector:q=>q==='#app'?app:dialog,addEventListener(){}},
    window:{addEventListener(){}},localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},
    setTimeout(){},clearTimeout(){}
  })
  const html=fs.readFileSync('HPL-Auction.html','utf8')
  vm.runInContext(html.split('<script type="module">')[1].split('</script>')[0],ctx)
  const csv=['Player,Auction status,Primary role,23 Jan,24 Jan,30 Jan,31 Jan,Phone',
   ...Array.from({length:40},(_,i)=>'Synthetic '+i+','+(i<4?'Captain':'Auction pool')+',Bowler,Yes,No,Yes,Yes,private')].join('\n')
  const players=ctx.readCSV(csv,'hpl3')
  assert.equal(players.length,36)
  assert.equal(players[0].name,'Synthetic 4')
  assert.equal(players[0].availability,'23 Jan, 30 Jan, 31 Jan')
  assert.doesNotMatch(JSON.stringify(players),/private/)
  await ctx.act('setup',{season:'hpl3',names:['Horizon Warriors','Horizon Smashers','SH Blasters','SunRisers Horizon'],budget:10000000,players})
  assert.match(app.innerHTML,/0 \/ 36 players/)
  assert.match(app.innerHTML,/Availability: 23 Jan, 30 Jan, 31 Jan/)
  assert.match(app.innerHTML,/9 slots, max ₹90 L/)
  assert.match(app.innerHTML,/value="100000" readonly/)
  for(let i=1;i<=10;i++)await ctx.act('bid',{team:i%2,price:i*100000})
  assert.match(app.innerHTML,/value="1200000" readonly/)
  await ctx.act('bid',{team:2,price:1100000})
  assert.match(app.innerHTML,/value="1200000" readonly/)
  await ctx.act('bid',{team:2,price:1200000})
  await ctx.act('sold')
  assert.match(app.innerHTML,/1 \/ 36 players/)
  assert.match(app.innerHTML,/1\/9 picks<span class="sr-only">, 8 open/)
  assert.match(app.innerHTML,/₹88 L/)
})

test('private shared UI locks before login and viewer gets no auctioneer controls',async()=>{
 const app={},dialog={close(){}},meta={content:'poll'}
 let authenticated=false, reads=0
 const ctx=vm.createContext({console,structuredClone,location:{protocol:'https:',pathname:'/',search:''},document:{
 querySelector:q=>q==='#app'?app:q==='dialog'?dialog:q.startsWith('meta')?meta:undefined,addEventListener(){}
 },window:{addEventListener(){}},setInterval(){},setTimeout(){},clearTimeout(){},
 AbortSignal,fetch:async(path,opt)=>{
   if(path==='./api/access'){authenticated=true;return {ok:true,json:async()=>({role:'viewer'})}}
   reads++;if(!authenticated)return {ok:false,status:401,text:async()=>'Viewer sign-in required'}
   return {ok:true,json:async()=>vm.runInContext('sample()',ctx)}
 }})
 const html=fs.readFileSync('HPL-Auction.html','utf8')
 vm.runInContext(html.split('<script type="module">')[1].split('</script>')[0],ctx)
 await new Promise(setImmediate)
 assert.match(app.innerHTML,/requires a private viewer or auctioneer key/)
 assert.doesNotMatch(app.innerHTML,/Team purses|On the block|Synthetic/)
 await ctx.requestAccess('synthetic viewer key');await ctx.enterRoom()
 assert.match(app.innerHTML,/Team purses/)
 assert.doesNotMatch(app.innerHTML,/Bid controls/)
 assert.equal(reads,2)
})

test('broadcast tile displays four original vector team logos and optional supplied stats',async()=>{
 const app={},dialog={close(){}},saved=new Map()
 const ctx=vm.createContext({
  console,structuredClone,location:{protocol:'file:'},
  document:{querySelector:q=>q==='#app'?app:dialog,addEventListener(){}},window:{addEventListener(){}},
  localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},setTimeout(){},clearTimeout(){}
 })
 const html=fs.readFileSync('HPL-Auction.html','utf8')
 vm.runInContext(html.split('<script type="module">')[1].split('</script>')[0],ctx)
 const players=Array.from({length:36},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:100000,availability:'23 Jan, 30 Jan',keeper:'Yes, comfortable keeping wickets'}))
 await ctx.act('setup',{season:'hpl3',names:['Horizon Warriors','Horizon Smashers','SH Blasters','SunRisers Horizon'],budget:10000000,players})
 for(const name of ['Horizon Warriors','Horizon Smashers','SH Blasters','SunRisers Horizon'])assert.match(app.innerHTML,new RegExp(name+' logo'))
 assert.match(app.innerHTML,/Base price/);assert.doesNotMatch(app.innerHTML,/Leading team/)
 assert.match(app.innerHTML,/Wicketkeeping/);assert.match(app.innerHTML,/Past HPL stats/);assert.match(app.innerHTML,/Not supplied/)
 const rows=ctx.readPastStatsCSV('Player,Season,Matches,Runs,Wickets\nSynthetic 0,Demo only,3,24,0')
 await ctx.act('importPastStats',{rows})
 assert.match(app.innerHTML,/Past HPL record/);assert.match(app.innerHTML,/Demo only/);assert.match(app.innerHTML,/Matches<\/small><strong>3/)
 assert.match(app.innerHTML,/Wickets<\/small><strong>0/)
 await ctx.act('bid',{team:0,price:100000})
 assert.match(app.innerHTML,/is-leading/);assert.match(app.innerHTML,/Next bid ₹2 L/);assert.match(app.innerHTML,/Current bid/);assert.match(app.innerHTML,/>1 bid</)
 await ctx.act('bid',{team:1,price:200000});assert.match(app.innerHTML,/>2 bids</);assert.match(app.innerHTML,/Horizon Warriors/);assert.match(app.innerHTML,/Horizon Smashers/)
})

test('registration sync shows all 42, 38 eligible and two replacement slots',()=>{
 const app={},dialog={innerHTML:'',open:false,close(){},showModal(){this.open=true}}
 const ctx=vm.createContext({console,structuredClone,location:{protocol:'file:'},
 document:{querySelector:q=>q==='#app'?app:dialog,addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},setTimeout(){},clearTimeout(){}})
 const source=fs.readFileSync('HPL-Auction.html','utf8').split('<script type="module">')[1].split('</script>')[0]
 vm.runInContext(source,ctx)
 vm.runInContext(`state=change(sample(),{kind:'setup',version:sample().version,season:'hpl3',names:teams,captains:['C1','C2','C3','C4'],budget:10000000,players:Array.from({length:38},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:100000}))});registration={registrationCount:42,rosterTotal:42,auctionPool:38,pending:[],status:'ready',locked:false};showRegistration()`,ctx)
 assert.match(dialog.innerHTML,/42<\/strong>/);assert.match(dialog.innerHTML,/2 possible unsold replacements/)
 assert.doesNotMatch(dialog.innerHTML,/Approve selected/);assert.match(dialog.innerHTML,/Lock registrations/)
})
test('historical cards default closed, retain same-player expanded card only',async()=>{
 const app={opened:[],querySelectorAll(){return this.opened}},dialog={close(){}},saved=new Map()
 const ctx=vm.createContext({console,structuredClone,location:{protocol:'file:'},
 document:{querySelector:q=>q==='#app'?app:dialog,addEventListener(){}},window:{addEventListener(){}},
 localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},setTimeout(){},clearTimeout(){}})
 vm.runInContext(fs.readFileSync('HPL-Auction.html','utf8').split('<script type="module">')[1].split('</script>')[0],ctx)
 const players=Array.from({length:36},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:100000,pastRecords:[{season:'S1',runs:15},{season:'S2',runs:20}]}))
 await ctx.act('setup',{season:'hpl3',names:['A','B','C','D'],budget:10000000,players})
 assert.doesNotMatch(app.innerHTML,/<details[^>]*\bopen\b/)
 app.opened=[{dataset:{record:'1'}}];vm.runInContext('render()',ctx)
 assert.match(app.innerHTML,/<details[^>]*data-record="1" open>/)
 assert.doesNotMatch(app.innerHTML,/<details[^>]*data-record="0" open>/)
 await ctx.act('pick',{id:1})
 assert.doesNotMatch(app.innerHTML,/<details[^>]*\bopen\b/)
})


test('private audit dashboard excludes viewers, reset is a separate confirmation and CSV strings are safe',async()=>{
 const app={},dialog={innerHTML:'',open:false,close(){this.open=false},showModal(){this.open=true}},saved=new Map()
 const ctx=vm.createContext({console,structuredClone,location:{protocol:'file:'},
 document:{querySelector:q=>q==='#app'?app:dialog,addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},setTimeout(){},clearTimeout(){}})
 vm.runInContext(fs.readFileSync('HPL-Auction.html','utf8').split('<script type="module">')[1].split('</script>')[0],ctx)
 vm.runInContext(`state=change(sample(),{kind:'setup',version:sample().version,season:'hpl3',names:['A','B','C','D'],budget:10000000,players:Array.from({length:36},(_,i)=>({name:'Demo '+i,role:'Bowler'}))});live=true;key='';render()`,ctx)
 assert.doesNotMatch(app.innerHTML,/data-act="audit"|Reset rehearsal/)
 vm.runInContext("key='synthetic';render();resetRehearsal()",ctx)
 assert.match(app.innerHTML,/data-act="audit"/);assert.match(app.innerHTML,/Reset rehearsal/)
 assert.match(dialog.innerHTML,/name="reset-confirm"/);assert.match(dialog.innerHTML,/required/)
 assert.equal(vm.runInContext('state.queue.length',ctx),36)
 vm.runInContext("page='audit';auditData={total:1,matching:1,events:[{id:1,timestamp:'2027-01-01T00:00:00Z',run:1,version:22,action:'bid',player:'<script>',team:'A',amount:100000,purseAfter:10000000,outcome:'accepted',details:{}}]};render()",ctx)
 assert.match(app.innerHTML,/Private audit trail/);assert.match(app.innerHTML,/Export full audit CSV/)
 assert.match(app.innerHTML,/&lt;script&gt;/);assert.doesNotMatch(app.innerHTML,/<script>/)
 assert.equal(ctx.csvCell('=1+2'),'"\'=1+2"')
 assert.equal(ctx.csvCell('  @sum(1,2)'),'"\'  @sum(1,2)"')
 assert.equal(ctx.csvCell(100000),'"100000"')
})
