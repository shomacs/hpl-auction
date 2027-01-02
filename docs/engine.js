const teams = ['Horizon Warriors','Horizon Smashers','SH Blasters','SunRisers Horizon']
const levels = {Beginner:25,Intermediate:50,Advanced:75,Expert:100}
function points([,position,role,bat,bowl,type,keeper]){
  const n = (position==='Middle Order'?75:100)+(role==='All Rounder'?150:100)
    +(levels[bat]||0)+(levels[bowl]||0)+({Fast:75,Medium:50,Spin:75}[type]||0)+(keeper==='Yes'?50:0)
  // Python round() ties go to the even hundred.
  return n%200===50?n-50:Math.round(n/100)*100
}
function check(ok,msg='Invalid auction data'){
  if(!ok) throw Error(msg)
}
const HPL3 = Object.freeze({slots:9,base:100000,purse:10000000,cap:9000000,teams:4,players:36})
const season3=s=>s.season==='hpl3'
const PAST_STATS_FIELDS=Object.freeze({matches:'Matches',battingInnings:'Batting Innings',runs:'Runs',ballsFaced:'Balls Faced',fours:'Fours',sixes:'Sixes',highest:'Highest',strikeRate:'Strike Rate',average:'Batting Average',wickets:'Wickets',bowlingOvers:'Bowling Overs',economy:'Economy',bestWickets:'Best Wickets',fieldingDismissals:'Fielding Dismissals',catches:'Catches',mvpPoints:'MVP Points',mvpRank:'MVP Rank'})
const pastText={highest:/^\d+\*?$/,bowlingOvers:/^\d+(\.\d+)?$/,bestWickets:/^\d+(\/\d+)?$/}
const pastIntegers=['matches','battingInnings','runs','ballsFaced','fours','sixes','wickets','fieldingDismissals','catches','mvpRank']
const normalizedName=n=>String(n).trim().toLowerCase().replace(/\s+/g,' ')
function cleanPastStats(data){
 if(data===undefined||data===null)return undefined
 check(data&&typeof data==='object'&&!Array.isArray(data),'Invalid historical stats')
 const result={}
 if(data.season!==undefined&&data.season!==''){
  check(typeof data.season==='string'&&data.season.length<=80,'Invalid historical season')
  result.season=data.season
 }
 for(const key of Object.keys(PAST_STATS_FIELDS)){
  const v=data[key]
  if(v===undefined||v===null||v==='')continue
  if(pastText[key]){
    const raw=String(v)
    check(raw.length<=24&&pastText[key].test(raw),'Invalid historical '+PAST_STATS_FIELDS[key])
    result[key]=raw
  }else{
    check(typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e7&&(key==='mvpPoints'||v>=0),'Invalid historical '+PAST_STATS_FIELDS[key])
    if(pastIntegers.includes(key))check(Number.isInteger(v),'Historical '+PAST_STATS_FIELDS[key]+' must be a whole number')
    result[key]=v
  }
 }
 check(Object.keys(PAST_STATS_FIELDS).some(k=>k in result),'Supply at least one historical statistic')
 return result
}
const competitionKey=s=>normalizedName(s?.season||'Unspecified competition')
function mergeRecords(current,legacy,incoming){
 const all=Array.isArray(current)?current:(legacy?[legacy]:[]),map=new Map()
 for(const r of [...all,...incoming]){
  const stats=cleanPastStats(r)
  check(stats,'Supply at least one historical statistic')
  const key=competitionKey(stats)
  map.set(key,{...(map.get(key)||{}),...stats})
 }
 check(map.size<=8,'Use at most eight historical competitions per player')
 return [...map.values()]
}
function mergePastStats(players,rows){
 check(Array.isArray(rows)&&rows.length>0&&rows.length<=players.length*8,'Invalid historical stats row count')
 const byName=new Map(players.map(p=>[normalizedName(p.name),p]))
 const provided=new Map(),seen=new Set()
 for(const row of rows){
  check(row&&typeof row.name==='string'&&row.name.trim(),'Missing historical player name')
  const n=normalizedName(row.name)
  check(byName.has(n),'Historical stats contain an unregistered player; check names')
  const stats=cleanPastStats(row.stats)
  check(stats,'Supply at least one historical statistic')
  const key=n+'|'+competitionKey(stats)
  check(!seen.has(key),'Duplicate historical stats player and competition');seen.add(key)
  const group=provided.get(n)||[];group.push(stats);provided.set(n,group)
 }
 return players.map(p=>{
  const incoming=provided.get(normalizedName(p.name));if(!incoming)return p
  const pastRecords=mergeRecords(p.pastRecords,p.pastStats,incoming)
  return {...p,pastStats:pastRecords.at(-1),pastRecords}
 })
}
function readPastStatsCSV(text){
 const {headers,rows}=csvRows(text)
 for(const h of new Set(headers))check(headers.filter(x=>x===h).length===1,'Duplicate historical CSV column '+h)
 const nameCol=headers.includes('Player')?'Player':'Name'
 check(headers.includes(nameCol)&&(Object.values(PAST_STATS_FIELDS).some(h=>headers.includes(h))||headers.includes('Bowling Economy')),'Historical CSV requires Player and at least one stat column')
 return rows.map((row,i)=>{
  check(row.length===headers.length,'Invalid historical CSV row '+(i+2))
  const get=h=>row[headers.indexOf(h)]||''
  check(get(nameCol).trim(),'Missing historical player name')
  const stats={}
  if(get('Season'))stats.season=get('Season')
  for(const [key,label] of Object.entries(PAST_STATS_FIELDS)){
   const raw=get(label)||(key==='economy'?get('Bowling Economy'):'')
   if(raw==='')continue
   if(pastText[key]){check(pastText[key].test(raw),'Invalid historical '+label+' on row '+(i+2));stats[key]=raw}
   else{check((key==='mvpPoints'?/^-?\d+(\.\d+)?$/:/^\d+(\.\d+)?$/).test(raw),'Invalid historical '+label+' on row '+(i+2));stats[key]=Number(raw)}
  }
  return {name:get(nameCol),stats:cleanPastStats(stats)}
 })
}
function fresh(names,budget,players,season='classic',captains=[]){
  check(season==='classic'||season==='hpl3','Unknown auction rules')
  if(season==='hpl3'){
    check(Array.isArray(names)&&names.length===HPL3.teams,'HPL #3 needs exactly 4 teams')
    check(budget===HPL3.purse,'HPL #3 purse must be ₹1 crore')
    check(Array.isArray(players)&&players.length>=HPL3.players,'HPL #3 needs at least 36 auction players (exclude all 4 captains)')
    check(Math.floor(players.length/HPL3.teams)*HPL3.base<=budget,'Purse cannot cover minimum team size')
  }
  check(Array.isArray(names)&&names.length>=2&&names.length<=16&&new Set(names).size===names.length,'Use 2 to 16 distinct teams')
  check(Number.isSafeInteger(budget)&&budget>0&&budget<=10000000,'Check the purse')
  check(Array.isArray(players)&&players.length&&players.length<=300,'Use 1 to 300 players')
  for(const n of [...names,...players.map(p=>p.name)]) check(typeof n==='string'&&n.trim()&&n.length<=55,'Check names (55 characters max)')
  const pool=players.map(({name,role,base,position='',bat='',bowl='',type='',keeper='',availability='',pastStats,pastRecords})=>{
    if(season==='hpl3')base=HPL3.base
    check(Number.isInteger(base)&&base>0&&base<=budget,'Check base prices')
    for(const v of [role,position,bat,bowl,type,keeper]) check(typeof v==='string'&&v.length<=100)
    check(typeof availability==='string'&&availability.length<=150,'Check availability field')
    const stats=cleanPastStats(pastStats)
    check(pastRecords===undefined||Array.isArray(pastRecords)&&pastRecords.length<=8,'Invalid historical competition records')
    const records=pastRecords?mergeRecords([],undefined,pastRecords):stats?[stats]:[]
    return {name,role,base,position,bat,bowl,type,keeper,availability,...(records.length?{pastStats:records.at(-1),pastRecords:records}:{})}
  })
  if(season==='hpl3'){
    check(new Set(pool.map(p=>normalizedName(p.name))).size===pool.length,'HPL #3 roster contains duplicate names')
    check(Array.isArray(captains)&&(captains.length===0||captains.length===4&&new Set(captains.map(n=>String(n).trim().toLowerCase())).size===4&&captains.every(n=>typeof n==='string'&&n.trim()&&n.length<=55)),'Enter all four distinct captains in team order, or leave blank')
    if(captains.length)check(!pool.some(p=>captains.some(n=>n.trim().toLowerCase()===p.name.trim().toLowerCase())),'Exclude captains from the auction pool')
  }else captains=[]
  return {names,budget,pool,queue:pool.map((_,i)=>i),results:[],bids:[],version:0,season,round:1,captains,started:false}
}
function balance(s,t){
  return s.results.reduce((v,r)=>r.team===t?v-r.price:v,s.budget)
}
function targetSlots(s){return season3(s)?Math.floor(s.pool.length/HPL3.teams):Infinity}
function slotsRemaining(s,t){
  return season3(s)?targetSlots(s)-s.results.filter(r=>r.team===t).length:Infinity
}
function squadsFull(s){return season3(s)&&s.names.every((_,t)=>slotsRemaining(s,t)===0)}
function rosterOpen(s){return season3(s)&&!s.rosterLocked&&!s.started&&!s.results.length&&!s.bids.length&&s.round===1}
function maxBid(s,t){
  const cash=balance(s,t), slots=slotsRemaining(s,t)
  if(!season3(s))return cash
  return slots<=0?0:Math.max(0,Math.min(HPL3.cap,cash-HPL3.base*(slots-1)))
}
function nextBid(s){
  const last=s.bids[s.bids.length-1],p=s.pool[s.queue[0]]
  if(!p)return null
  if(!last)return season3(s)?HPL3.base:p.base
  return last.price+(season3(s)?last.price<1000000?100000:last.price<3000000?200000:500000:50000)
}
function canBid(s,t,price=nextBid(s)){
  const last=s.bids[s.bids.length-1]
  return s.queue.length>0&&Number.isInteger(t)&&!!s.names[t]&&last?.team!==t&&slotsRemaining(s,t)>0&&price<=maxBid(s,t)&&price>=nextBid(s)&&(!season3(s)||price===nextBid(s))
}
function change(state,a){
  check(a.version===state.version,'Auction updated. Review before trying again.')
  let s=JSON.parse(JSON.stringify(state))
  const id=s.queue[0], last=s.bids[s.bids.length-1]
  switch(a.kind){
    case 'setup':
      s=fresh(a.names,a.budget,a.players,a.season??'classic',a.captains??[])
      break
    case 'resetRehearsal':
      check(season3(s),'Rehearsal reset is available only for HPL #3')
      check(a.confirm==='RESET REHEARSAL','Explicit rehearsal reset confirmation required')
      s.queue=s.pool.map((_,i)=>i)
      s.results=[];s.bids=[];s.round=1;s.started=false;s.rosterLocked=false
      break
    case 'lockRoster':
      check(rosterOpen(s),'Roster can only be locked before the auction starts')
      s.rosterLocked=true
      break
    case 'addPlayers': {
      check(rosterOpen(s),'Players may only be added before the auction starts')
      check(Array.isArray(a.players)&&a.players.length>0,'Add at least one new player')
      const originalCount=s.pool.length
      const updated=fresh(s.names,s.budget,[...s.pool,...a.players],'hpl3',s.captains??[])
      s.pool=updated.pool
      s.queue.push(...s.pool.slice(originalCount).map((_,i)=>originalCount+i))
      break
    }
    case 'importPastStats': {
      check(rosterOpen(s),'Historical stats can only be imported before the auction starts')
      const captains=s.captains||[]
      check(Array.isArray(a.rows)&&a.rows.length>0&&a.rows.length<=(s.pool.length+captains.length)*8,'Invalid historical stats row count')
      const knownCaptains=new Map(captains.map((n,i)=>[normalizedName(n),i]))
      const capStats=s.captainPastStats||captains.map(()=>null),capRecords=s.captainPastRecords||captains.map(()=>null),otherRows=[],seen=new Set()
      for(const row of a.rows){
        check(row&&typeof row.name==='string'&&row.name.trim(),'Missing historical player name')
        const name=normalizedName(row.name)
        const stats=cleanPastStats(row.stats)
        check(stats,'Supply at least one historical statistic')
        const recordKey=name+'|'+competitionKey(stats)
        check(!seen.has(recordKey),'Duplicate historical stats player and competition')
        seen.add(recordKey)
        if(knownCaptains.has(name)){
          const index=knownCaptains.get(name)
          capRecords[index]=mergeRecords(capRecords[index],capStats[index],[stats])
          capStats[index]=capRecords[index].at(-1)
        }else otherRows.push(row)
      }
      if(otherRows.length)s.pool=mergePastStats(s.pool,otherRows)
      if(capStats.some(Boolean)){s.captainPastStats=capStats;s.captainPastRecords=capRecords}
      break
    }
    case 'pick':
      check(!last&&s.queue.includes(a.id),'Clear bids first')
      s.queue=[a.id,...s.queue.filter(i=>i!==a.id)]
      break
    case 'bid':
      check(id!==undefined&&Number.isInteger(a.team)&&s.names[a.team]&&a.team!==last?.team,'Select a different team')
      check(Number.isInteger(a.price)&&a.price>=nextBid(s),'Bid below minimum')
      if(season3(s)){
        check(a.price===nextBid(s),'Use the exact next bid increment')
        check(slotsRemaining(s,a.team)>0,'Squad is full')
        check(a.price<=maxBid(s,a.team),'Bid exceeds cap or leaves insufficient reserve for remaining squad slots')
      }
      check(a.price<=balance(s,a.team),'Insufficient purse')
      check(s.bids.length<1000,'Bid limit reached')
      if(season3(s))s.started=true
      s.bids.push({price:a.price,team:a.team})
      break
    case 'back':
      check(last)
      s.bids.pop()
      break
    case 'sold':
    case 'unsold':
      check(id!==undefined&&!!last===(a.kind==='sold'))
      if(season3(s)&&last){
        check(Number.isInteger(last.price)&&last.price>=HPL3.base&&!!s.names[last.team]&&slotsRemaining(s,last.team)>0&&last.price<=maxBid(s,last.team),'Sale exceeds squad or purse limit')
        const prior={...s,bids:s.bids.slice(0,-1)}
        check(last.price===nextBid(prior),'Sale must use the exact next bid')
      }
      if(season3(s))s.started=true
      s.results.unshift({id,team:last?.team??null,price:last?.price??0})
      s.queue.shift()
      s.bids=[]
      if(squadsFull(s)&&s.queue.length){
        const surplus=s.queue.map(id=>({id,team:null,price:0,autoUnallocated:true}))
        s.results.unshift(...surplus.reverse())
        s.queue=[]
      }
      break
    case 'undo':
      check(!last&&s.results.length,'Clear active bids first')
      if(season3(s)&&s.results[0].autoUnallocated){
        const restored=[]
        while(s.results[0]?.autoUnallocated)restored.unshift(s.results.shift().id)
        s.queue.unshift(...restored)
      }
      s.queue.unshift(s.results.shift().id)
      break
    case 'recall':
      check(!last&&s.results.some(r=>r.team===null))
      if(season3(s)){
        check(!squadsFull(s),'All squads are full; unsold players remain available as replacements')
        check(!s.queue.length,'Complete this auction round before recalling unsold players')
        check(s.round===1,'Second pass is complete; allocate remaining players at base')
        s.round=2
      }
      s.queue.push(...s.results.filter(r=>r.team===null).reverse().map(r=>r.id))
      s.results=s.results.filter(r=>r.team!==null)
      break
    case 'allocate':
      check(season3(s)&&s.round===2&&!s.queue.length&&!last,'Complete both auction passes first')
      check(Array.isArray(a.order)&&a.order.length===s.names.length&&new Set(a.order).size===s.names.length&&a.order.every(t=>Number.isInteger(t)&&t>=0&&t<s.names.length),'Invalid rotation order')
      let remaining=s.results.filter(r=>r.team===null).reverse()
      if(a.playerOrder!==undefined){
        check(Array.isArray(a.playerOrder)&&a.playerOrder.length===remaining.length&&new Set(a.playerOrder).size===remaining.length&&a.playerOrder.every(id=>remaining.some(r=>r.id===id)),'Invalid unsold player draw')
        remaining=a.playerOrder.map(id=>remaining.find(r=>r.id===id))
      }
      check(remaining.length>0&&!squadsFull(s)&&remaining.length>=s.names.reduce((n,_,t)=>n+slotsRemaining(s,t),0),'Unfilled slots and unsold players do not match')
      s.results=s.results.filter(r=>r.team!==null)
      let turn=0
      for(const r of remaining){
        if(squadsFull(s)){s.results.unshift(r);continue}
        let visited=0
        while(slotsRemaining(s,a.order[turn])===0&&visited<s.names.length){turn=(turn+1)%s.names.length;visited++}
        const t=a.order[turn]
        check(slotsRemaining(s,t)>0&&HPL3.base<=maxBid(s,t),'Unable to allocate without exceeding squad or budget limit')
        s.results.unshift({id:r.id,team:t,price:HPL3.base})
        turn=(turn+1)%s.names.length
      }
      break
    default: throw Error('Unknown action')
  }
  s.version=state.version+1
  return s
}
function sample(){
  const players='Aman Verma,Dev Patel,Arjun Rao,Sameer Gupta,Anil Joshi,Karan Shah,Rajat Das,Vijay Bose,Aditya Jain,Manish Roy,Ajay Nair,Rishi Sen,Rohan Sharma,Vikram Singh,Siddharth Rao,Akash Mehta,Nikhil Reddy,Pranav Kumar,Rahul Dutta,Raj Malhotra,Varun Sinha,Kunal Yadav,Ashwin Rao,Shiv Kapoor,Harsh Goyal,Deepak Rana,Suraj Dev,Ankit Paul,Amar Bhat,Aryan Sen,Kiran Rao,Neel Verma,Parth Shah,Ishan Kumar,Ravi Raj,Yash Gupta,Sam Thomas,Rajesh Gupta,Sunny Shah,Anuj Singh,Mohit Rao,Rohit Das,Jay Rao,Alok Soni,Kartik Roy,Arun Pillai,Prakash Nair,Rajiv Shah,Vishal Gupta,Abhay Das'.split(',').map((name,i)=>{
    const role=['All Rounder','Bowler','Batsman'][i%3],position=['Middle Order','Finisher','Opener'][i%3]
    const bat=i%3===1?'Intermediate':'Advanced',bowl=i%3===2?'NA':'Advanced',type=['Medium','Spin','None'][i%3]
    return {name,role,position,bat,bowl,type,base:500*points([name,position,role,bat,bowl,type])}
  })
  let s=fresh(teams,10000000,players)
  for(const [i,price] of [1200,1800,2300,0,1500,900,2200,1700,0,2400,1100,1600].entries()){
    if(price)s=change(s,{version:s.version,kind:'bid',price:price*500,team:i%4})
    s=change(s,{version:s.version,kind:price?'sold':'unsold'})
  }
  return s
}
function csvRows(text){
 const rows=[]
 let field='',row=[],quote=false
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')+'\n'
 for(let i=0;i<text.length;i++){
 const c=text[i]
 if(c==='"'){
 if(quote&&text[i+1]==='"'){field+=c;i++}else quote=!quote
 }else if(!quote&&(c===','||c==='\n')){
 row.push(field.trim());field=''
 if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
 }else field+=c
 }
 check(!quote&&rows.length>1,'Invalid CSV')
 const headers=rows.shift()
 return {headers,rows}
}
function readCSV(text,season='classic'){
 const {headers,rows}=csvRows(text)
 if(season==='hpl3'){
  const names=['Name','Player'],roles=['Skill','Primary role']
  const col=(row,aliases)=>{for(const h of aliases){const i=headers.indexOf(h);if(i>=0)return row[i]||''}return ''}
  for(const h of [...new Set(headers)])check(headers.filter(x=>x===h).length===1,'Duplicate CSV column '+h)
  return rows.filter(r=>col(r,['Auction status']).trim().toLowerCase()!=='captain').map((r,i)=>{
   const name=col(r,names),role=col(r,roles)
   check(r.length===headers.length&&name&&role,'Check CSV player row '+(i+2)+' (Name and Skill required)')
   const dates=['23 Jan','24 Jan','30 Jan','31 Jan'].filter(d=>/^yes$/i.test(col(r,[d])))
   const availability=col(r,['Availability'])||(headers.includes('23 Jan')?dates.join(', ')||'None listed':'')
   return {name,role,position:col(r,['Preferred Playing Position','Preferred batting position']),bat:col(r,['Batting Skill Level','Batting skill']),bowl:col(r,['Bowler Skill Level','Bowling skill']),type:col(r,['Bowler Type','Bowling style']),keeper:col(r,['Wicket Keeper','Wicketkeeping']),availability,base:HPL3.base}
  })
 }
 const columns=['Name','Preferred Playing Position','Skill','Batting Skill Level','Bowler Skill Level','Bowler Type','Wicket Keeper']
 for(const name of [...columns,'Base']){
   check(headers.indexOf(name)===headers.lastIndexOf(name),'Duplicate CSV column '+name)
 }
 return rows.map((r,i)=>{
   const get=n=>r[headers.indexOf(n)]||''
   const values=columns.map(get)
   const [name,position,role,bat,bowl,type,keeper]=values
   const price=get('Base')
   check(r.length===headers.length&&name&&role&&(price||position&&bat),'Check CSV row '+(i+2))
   check(!price||/^[0-9]+$/.test(price),'Use whole rupees in the Base column on row '+(i+2))
   return {name,position,role,bat,bowl,type,keeper,base:price?Number(price):500*points(values)}
 })
}
export {change,teams,balance,sample,points,check,season3,slotsRemaining,maxBid,nextBid,canBid,HPL3,targetSlots,squadsFull,rosterOpen,readCSV,csvRows,PAST_STATS_FIELDS,readPastStatsCSV,mergePastStats}
