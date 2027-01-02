import {change,teams,balance,sample,points,check,season3,slotsRemaining,maxBid,nextBid,canBid,HPL3,targetSlots,squadsFull,rosterOpen,readCSV,PAST_STATS_FIELDS,readPastStatsCSV,mergePastStats} from './engine.js'
import {teamIdentity,teamCrest,leagueMark} from './brand.js'
const $=q=>document.querySelector(q), app=$('#app'), dialog=$('dialog')
const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
const num=v=>'₹'+(v>=1e7?v/1e7+' Cr':v>=1e5&&v%1000===0?v/1e5+' L':v.toLocaleString('en-IN'))
const paths={
  room:'M3 19l10-10M8 5l4-4 10 10-4 4zM12 21h10',
  players:'M15 21v-2a6 5 0 0 0-12 0v2M9 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8M16 4q6 3 0 6m2 5q4 1 3 6',
  teams:'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6zM8 11l3 3 5-5',
  history:'M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v6l4 2',
  screen:'M2 4h20v13H2zM12 17v4m-4 0h8',
  shuffle:'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18q4 0 6-3m5-6q2-3 7-3m-3-3 3 3-3 3',
  down:'M6 9l6 6 6-6',back:'M9 5l-6 6 6 6M3 11h12q6 0 6 8',
  check:'M4 12l5 5L20 6',next:'M5 5l10 7-10 7zM19 5v14',
  purse:'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h15V8m1 4h-6v4h6z',
  list:'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  arrow:'M4 12h16m-6-6 6 6-6 6',close:'M5 5l14 14M19 5 5 19'
}
const icon=n=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[n]}"/></svg>`
const button=(act,label,cls='',disabled=false)=>`<button type="button" class="${cls}" data-act="${act}" ${disabled?'disabled':''}>${label}</button>`
const identity=i=>teamIdentity(state.names[i],i)
const crest=i=>teamCrest(state.names[i],i)
const teamVars=i=>{const t=identity(i);return `--field:${t.field};--accent:${t.accent};--on-field:${t.text}`}
const tabs={room:'Auction',players:'Players',teams:'Teams',history:'History',audit:'Audit'}
let state,live=false,key='',page='room',project=false,busy=false,timer,offline=false,delayed=false,privateAccess=false,locked=false,watchStarted=false,syncEnabled=false,registration=null,regTimer=null,regBusy=false,recordOwner=null,expandedRecords=new Set()
let auditData=null,auditError='',auditBusy=false,auditPaged=false,auditAction='',auditRun='',auditExporting=false
const connectionLabel=()=>offline?'Offline':!live?'Demo':delayed?'30s refresh':'Live'
const localKey="hpl-inr-v1"
function announce(content,duration=3500){
 $('#toast').innerHTML=content
 clearTimeout(timer)
 timer=setTimeout(()=>$('#toast').innerHTML='',duration)
}
function toast(msg){announce(`<p>${esc(msg)}</p>`)}
function announceSale(sale){
 announce(`<div class="sale" style="${teamVars(sale.team)}">${crest(sale.team)}<div><span>Sold to ${esc(state.names[sale.team])}</span><strong>${esc(state.pool[sale.id].name)}</strong></div><b>${num(sale.price)}</b></div>`,5000)
}
const editor=()=>!live||!!key
function modal(title,body){
 dialog.innerHTML=`<div class="dialog-head"><h2>${title}</h2>${button('close',icon('close')+'<span class="sr-only">Close</span>','icon-button')}</div>${body}`
 if(!dialog.open)dialog.showModal()
}
function render(){
 const s=state
 const owner=page==='room'&&s.queue.length?`${s.queue[0]}:${s.pool[s.queue[0]].name}`:null
 if(owner!==recordOwner){expandedRecords=new Set();recordOwner=owner}
 else if(owner!=null&&app.querySelectorAll)expandedRecords=new Set([...app.querySelectorAll('details[data-record][open]')].map(el=>el.dataset.record))
 const oldSearch=page==='players'&&$('[type=search]')
 const oldRole=page==='players'&&$('#filter')
 const focused=document.activeElement
 app.innerHTML=`<header${project?' hidden':''}><div class="wrap bar">
 <div class="brand">${leagueMark()}<span>Horizon Premiere League</span></div>
 ${project?'':`<nav aria-label="Main">${Object.entries(tabs).filter(([k])=>k!=='audit'||live&&!!key).map(([k,v])=>button(k,icon(k==='audit'?'history':k)+v,k===page?'active':'')).join('')}</nav>`}
 ${button('account',(editor()?'Auctioneer':'Viewer')+icon('down'),'account')}
 </div></header>
 <main class="wrap ${project?'project-mode':''}">
 <div class="title">${project?leagueMark():''}<h1>${project?'Live auction':page==='room'?'Auction room':tabs[page]}</h1>${season3(s)?'<span class="season">HPL #3</span>':''}<span class="badge">${connectionLabel()}</span>
 <div class="tools">${toolbar()}${button('project',icon('screen')+(project?'Exit display':'Display mode'),'plain')}</div></div>
 ${page==='room'?`<div class="grid"><section>${progress()}${hero()}${editor()&&!project&&s.queue.length?controls():''}${playerDetails()}</section>
 <aside>${purses()}${project?'':`<article class="recent"><div class="panel-head"><h2>Recent sales</h2>${button('history','View all','link')}</div>
 ${results(s.results.filter(r=>r.team!==null).slice(0,5))}</article>`}</aside></div>`:other()}
 </main>`
 const focusedAction=focused?.dataset?.act
 if(focusedAction&&!dialog.open)document.querySelector(`[data-act="${focusedAction}"]`)?.focus?.({preventScroll:true})
 if(oldSearch&&oldRole&&(oldSearch.value||oldRole.value||focused===oldSearch||focused===oldRole)){
   const search=$('[type=search]'),role=$('#filter')
   search.value=oldSearch.value
   role.value=oldRole.value
   if(role.selectedIndex<0)role.value=''
   filterPlayers()
   if(focused===oldSearch){
     search.focus({preventScroll:true})
     search.setSelectionRange(oldSearch.selectionStart,oldSearch.selectionEnd)
   }else if(focused===oldRole)role.focus({preventScroll:true})
 }
}
function toolbar(){
 if(project||page!=='room'||!editor())return ''
 const s=state
 const registrations=syncEnabled&&key?button('registration',`Registrations ${registration?.registrationCount??'…'}${registration?.auctionPool!=null?` (${registration.auctionPool} eligible)`:''}`,'plain'):''
 const roster=rosterOpen(s)?button('addPlayers','Add players','plain')+button('pastStats','Import past stats','plain'):''
 return registrations+roster+(season3(s)?button('reset-rehearsal','Reset rehearsal','plain'):'')+button('shuffle',icon('shuffle')+'Random pick','plain',!!s.bids.length||!s.queue.length)
}
function progress(){
 const s=state,count=s.results.length,sold=s.results.filter(r=>r.team!==null).length
 const done=[...s.results].reverse().map(r=>r.team===null?'<i class="lot-unsold"></i>':`<i style="background:${identity(r.team).accent}"></i>`).join('')
 const upcoming=s.queue.map((_,i)=>`<i class="${i?'lot-waiting':'lot-current'}"></i>`).join('')
 return `<div class="progress"><div class="progress-text"><strong>${count} / ${s.pool.length} players</strong><span>${sold} sold</span><span>${count-sold} unsold</span><span>${s.queue.length} to go</span>${season3(s)?`<span>Pass ${s.round}</span>`:''}</div>
 <div class="lots ${s.pool.length>90?'lots-dense':''}" aria-hidden="true">${done}${upcoming}</div></div>`
}
function historicalStats(p,remember=false){
 const records=p.pastRecords?.length?p.pastRecords:p.pastStats?[p.pastStats]:[]
 if(!records.length)return '<div class="past-empty"><span>Past HPL stats</span><span>Not supplied</span></div>'
 const groups=[['Experience',['matches']],['Batting',['battingInnings','runs','ballsFaced','fours','sixes','highest','strikeRate','average']],['Bowling',['wickets','bowlingOvers','economy','bestWickets']],['Fielding & MVP',['fieldingDismissals','catches','mvpPoints','mvpRank']]]
 const cards=stats=>groups.map(([label,keys])=>{
  const metrics=keys.filter(k=>stats[k]!==undefined).map(k=>`<div><small>${PAST_STATS_FIELDS[k]}</small><strong>${esc(stats[k])}</strong></div>`).join('')
  return metrics?`<section class="past-group"><h3>${label}</h3><div class="historical-grid">${metrics}</div></section>`:''
 }).join('')
 return `<div class="past-stats"><h2>Past HPL record</h2>${records.map((stats,i)=>`<details class="record-card" ${remember?'data-record="'+i+'" '+(expandedRecords.has(String(i))?'open':''):''}><summary>${esc(stats.season||'Prior competition')}</summary><div class="past-groups">${cards(stats)}</div></details>`).join('')}</div>`
}
function bidTrail(bids){
 const recent=bids.slice(-6).reverse()
 if(!recent.length)return ''
 return `<div class="trail"><span>${bids.length===1?'1 bid':bids.length+' bids'}</span><ol aria-label="Latest bids, newest first">${recent.map(b=>`<li>${crest(b.team)}<span class="sr-only">${esc(state.names[b.team])}</span><b>${num(b.price)}</b></li>`).join('')}</ol></div>`
}
function bidDuel(last,bids){
 const challenger=last?bids.slice(0,-1).reverse().find(b=>b.team!==last.team):null
 const tile=(bid,label,placeholder)=>bid?`<div class="duel-side">${crest(bid.team)}<small>${label}</small><b>${esc(state.names[bid.team])}</b><strong>${num(bid.price)}</strong></div>`:`<div class="duel-side"><span class="duel-ghost" aria-hidden="true">?</span><small>${placeholder}</small></div>`
 return `<div class="duel-card" role="group" aria-label="Live bidding duel"><div class="duel-heading">LIVE BIDDING DUEL</div><div class="duel-pair">${tile(last,'Leading team','Awaiting bid')}<span class="duel-versus" aria-label="versus">VS</span>${tile(challenger,'Last challenger','Awaiting challenge')}</div></div>`
}
function completeBoard(){
 const s=state,unsold=s.results.filter(r=>r.team===null).length,open=season3(s)&&unsold&&!squadsFull(s)
 const heading=open?(s.round===1?'First pass complete':'Second pass complete'):'Auction complete'
 const note=season3(s)&&squadsFull(s)&&unsold?`<p>${unsold} unsold players remain available as replacements. All squads are full.</p>`:unsold?`<p>${unsold} players are still unsold.</p>`:'<p>Every player has a team.</p>'
 const resume=editor()&&!project&&unsold&&!squadsFull(s)?(season3(s)&&s.round===2?button('allocate','Allocate remaining at base','primary'):button('recall','Recall unsold','primary')):''
 return `<article class="hero complete-card"><div class="board"><h1>${heading}</h1>${note}<div class="flex">${resume}${button('export','Export results')}</div></div></article>`
}
function hero(){
 const s=state,id=s.queue[0],p=s.pool[id],last=s.bids[s.bids.length-1]
 if(!p)return completeBoard()
 const traits=[p.role,p.position,/^yes\b/i.test(p.keeper)?'Wicket keeper':''].filter(Boolean)
 return `<article class="hero ${last?'has-leader':''}" ${last?`style="${teamVars(last.team)}"`:''}>
 <div class="board">
 <div class="player-head"><div class="lot-line"><span class="player-monogram" aria-hidden="true">${esc(p.name.split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase())}</span><span class="lot-number">Player ${id+1}</span></div><h1 class="${p.name.length>20?'long-name':''}">${esc(p.name)}</h1>
 <ul class="tags">${traits.map(v=>`<li>${esc(v)}</li>`).join('')}</ul></div>
 <div class="score"><div class="bid-now"><span>${last?'Current bid':'Base price'}</span><b>${num(last?last.price:p.base)}</b><small>${last?`Next bid ${num(nextBid(s))}, base ${num(p.base)}`:'Waiting for the opening bid'}</small></div>
 ${bidDuel(last,s.bids)}</div>
 ${bidTrail(s.bids)}
 </div>
</article>`
}
function playerDetails(){
 const p=state.pool[state.queue[0]]
 if(!p)return ''
 const skills=[['Batting',p.bat],['Bowling',p.bowl],['Bowling style',p.type],['Wicketkeeping',p.keeper]].filter(([,v])=>v&&v!=='NA'&&v!=='None')
 const dates=(p.availability||'').split(',').map(x=>x.trim()).filter(Boolean)
 const availability=p.availability||'Not supplied'
 return `<article class="player-details"><dl class="stats">${skills.length?skills.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join(''):'<div><dt>Skills</dt><dd>Not supplied</dd></div>'}
 <div class="availability" aria-label="Availability: ${esc(availability)}"><dt>Available</dt><dd>${dates.length?dates.map(x=>`<span>${esc(x)}</span>`).join(''):'Not supplied'}</dd></div></dl>
 ${project?'':historicalStats(p,true)}</article>`
}
function bidderStatus(t,price){
 const s=state,last=s.bids[s.bids.length-1]
 if(last?.team===t)return 'Leading'
 if(slotsRemaining(s,t)<=0)return 'Squad full'
 if(!canBid(s,t,price))return `Limit ${num(maxBid(s,t))}`
 return season3(s)?`${slotsRemaining(s,t)} slots, max ${num(maxBid(s,t))}`:`${num(balance(s,t))} left`
}
function controls(){
 const s=state,last=s.bids[s.bids.length-1],min=nextBid(s),strict=season3(s)
 const amount=strict?`<div class="next-bid"><span>Next bid</span><b>${num(min)}</b><input type="hidden" name="price" value="${min}" readonly></div>`
  :`<label>Bid amount (₹)<div class="amount">${button('minus','−')}<input name="price" aria-label="Bid amount" type="number" required min="${min}" value="${min}">${button('plus','+')}</div></label>`
 const bidders=s.names.map((n,t)=>`<button type="button" class="bidder ${last?.team===t?'is-leading':''}" style="${teamVars(t)}" data-act="bid-${t}" ${canBid(s,t,min)?'':'disabled'}>${crest(t)}<span><b>${esc(n)}</b><small>${bidderStatus(t,min)}</small></span></button>`).join('')
 return `<article class="controls"><form id="bid"><div class="panel-head">${amount}<p class="hint">${strict?'Tap a team to place this bid. Steps are ₹1 L up to ₹10 L, ₹2 L up to ₹30 L, then ₹5 L. Limit ₹90 L per player.':'Set the amount, then tap a team to place the bid. Minimum step ₹50,000.'}</p></div>
 <div class="bidders" role="group" aria-label="Place bid for">${bidders}</div></form>
 <div class="actions">${button('sold',icon('check')+(last?`Sell for ${num(last.price)}`:'Sell'),'sell',!last)}${button('unsold',icon('next')+'Mark unsold','',!!last)}${button('back',icon('back')+'Undo bid','',!last)}</div></article>`
}
function slotPips(t){
 const s=state,picked=s.results.filter(r=>r.team===t).length
 if(!season3(s))return `<span>${picked} players</span>`
 const total=targetSlots(s)
 return `<span class="pips" aria-hidden="true">${Array.from({length:total},(_,i)=>`<i class="${i<picked?'filled':''}"></i>`).join('')}</span><span>${picked}/${total} picks<span class="sr-only">, ${slotsRemaining(s,t)} open</span></span>`
}
function purses(){
 const s=state,leader=s.bids[s.bids.length-1]?.team
 return `<article class="purses"><div class="panel-head"><h2>Team purses</h2>${project?'':button('teams','View teams','link')}</div>
 <div class="team-list">${s.names.map((n,t)=>{
 const cash=balance(s,t)
 return `<div class="team ${leader===t?'is-leading':''}" style="${teamVars(t)}">${crest(t)}<div class="team-info"><div class="row"><div class="team-name"><b>${esc(n)}</b>${s.captains?.[t]?`<small>${esc(s.captains[t])}</small>`:''}</div><b class="cash">${num(cash)}</b></div>
 <div class="track"><div style="width:${cash/s.budget*100}%"></div></div>
 <div class="row team-meta"><div class="slots">${slotPips(t)}</div>${season3(s)?`<span>Max bid ${num(maxBid(s,t))}</span>`:`<span>${num(s.budget-cash)} spent of ${num(s.budget)}</span>`}</div></div></div>`
 }).join('')}</div></article>`
}
function results(rows,inSquad=false){
 return rows.map(r=>{
 const p=state.pool[r.id],sold=r.team!==null
 const detail=inSquad?p.role:sold?state.names[r.team]:'Unsold'
 const mark=inSquad?'':sold?crest(r.team):'<i class="no-team"></i>'
 return `<div class="result">${mark}<div><b>${esc(p.name)}</b><small>${esc(detail)}</small></div><b class="tail">${r.price?num(r.price):'—'}</b></div>`
 }).join('')||`<p class="empty">${inSquad?'No players bought yet.':'Sales will appear here as players are sold.'}</p>`
}
function squad(name,i){
 const s=state,bought=s.results.filter(r=>r.team===i),captainHistory=s.captainPastStats?.[i]
 const facts=[['Purse left',num(balance(s,i))],...(season3(s)?[['Picks left',slotsRemaining(s,i)],['Max bid',num(maxBid(s,i))]]:[['Players',bought.length]])]
 return `<article class="squad" style="${teamVars(i)}"><div class="squad-head">${crest(i)}<h2>${esc(name)}</h2>${s.captains?.[i]?`<p>Captain ${esc(s.captains[i])}</p>`:''}</div>
 <dl class="squad-facts">${facts.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
 <div class="squad-body">${captainHistory?`<div class="captain-history">${historicalStats({pastStats:captainHistory,pastRecords:s.captainPastRecords?.[i]})}</div>`:''}${results(bought,true)}</div></article>`
}
function historyPage(){
 const s=state,hasUnsold=s.results.some(r=>r.team===null)
 const secondPass=season3(s)&&s.round===2
 const reopen=secondPass?button('allocate','Allocate remaining at base','',!!s.bids.length||!!s.queue.length||squadsFull(s)||!hasUnsold)
  :button('recall','Recall unsold','',!!s.bids.length||!hasUnsold||season3(s)&&(!!s.queue.length||squadsFull(s)))
 return `<article class="list-page"><div class="list-tools">${button('export','Export CSV')}${editor()?button('undo','Undo latest result','',!s.results.length||!!s.bids.length)+reopen:''}</div>${results(s.results)}</article>`
}
function playersPage(){
 const s=state,roles=[...new Set(s.pool.map(p=>p.role))]
 const status=(i,r)=>{
  if(r)return r.team===null?'Unsold':`${crest(r.team)}<span>${esc(s.names[r.team])}</span><b>${num(r.price)}</b>`
  if(s.queue[0]===i)return '<span class="on-block">On the block</span>'
  return editor()?button('pick-'+i,'Bring up','',!!s.bids.length):'Available'
 }
 return `<article class="list-page"><div class="list-tools"><input type="search" placeholder="Find a player" aria-label="Find a player"><select aria-label="Filter role" id="filter"><option value="">All roles</option>${roles.map(r=>'<option>'+esc(r)+'</option>').join('')}</select></div>
 ${[...s.queue,...s.results.map(r=>r.id)].map(i=>{
 const p=s.pool[i]
 return `<div class="result player" data-id="${i}"><span class="roster-number">${i+1}</span><div><b>${esc(p.name)}</b><small>${esc(p.role)}</small></div><span class="base">Base ${num(p.base)}</span><div class="tail">${status(i,s.results.find(r=>r.id===i))}</div></div>`
 }).join('')}</article>`
}
function other(){
 if(page==='audit')return live&&key?auditPage():''
 if(page==='teams')return `<div class="squads">${state.names.map(squad).join('')}</div>`
 return page==='history'?historyPage():playersPage()
}
async function api(data,token=key){
 const res=await fetch('./api/state',{cache:'no-store',signal:data?undefined:AbortSignal.timeout?.(15000),...(data?{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})
 if(!res.ok){const err=Error(await res.text());err.status=res.status;throw err}
 return res.json()
}
async function requestAccess(token){
 const res=await fetch('./api/access',{method:'POST',headers:{Authorization:'Bearer '+token},cache:'no-store'})
 if(!res.ok)throw Error(await res.text())
 return res.json()
}
function lockRoom(){
 locked=true;key='';state=null;registration=null;auditData=null;page='room';dialog.close()
 app.innerHTML='<main class="access"><article>'+leagueMark()+'<h1>HPL auction access</h1><p>This shared auction requires a private viewer or auctioneer key.</p><form id="viewerLogin"><label>Access key<input type="password" name="key" required autocomplete="current-password"></label><button class="primary">Sign in</button><p role="alert"></p></form></article></main>'
}
async function enterRoom(){
 state=await api();locked=false;offline=false;render();if(syncEnabled&&key)void loadRegistration()
 if(!watchStarted){watchStarted=true;watchRoom(document.querySelector('meta[name=shared]').content==='push')}
}
function loadLocal(){return JSON.parse(localStorage.getItem(localKey))||sample()}
function accept(s){
 if(s.version<state.version)return
 const sale=s.results.length>state.results.length&&state.queue.length?s.results.find(r=>r.id===state.queue[0]&&r.team!==null):null
 state=s
 dialog.close()
 render()
 if(sale)announceSale(sale)
}
async function act(kind,params={}){
 if(busy)return
 busy=true
 try{
 const a={kind,...params,version:state.version}
 const s=live?await api(a):change(loadLocal(),a)
 if(!live)localStorage.setItem(localKey,JSON.stringify(s))
 if(kind==='pick'||kind==='resetRehearsal')page='room'
 accept(s)
 if(kind==='resetRehearsal'){if(syncEnabled&&key)void loadRegistration();toast('Rehearsal reset. Previous audit retained.')}
 if(['unsold','setup','undo','recall','allocate','addPlayers','importPastStats'].includes(kind))toast(kind==='unsold'?'Marked unsold':'Auction updated')
 }catch(e){dialog.close();toast(e.message)}
 finally{busy=false}
}
function setup(){
 modal('New auction',`<form id="setup"><p>This replaces all results. Export the history first. Only upload players who agree to public display.</p>
 <label>Auction rules<select name="season"><option value="classic" ${!season3(state)?'selected':''}>Classic (other tournaments)</option><option value="hpl3" ${season3(state)?'selected':''}>HPL #3 (4 captains · 36+ picks)</option></select></label>
 <label>Teams, one per line<textarea required name="teams">${esc(state.names.join('\n'))}</textarea></label>
 <label>HPL #3 captains (optional), one per line in the same team order<textarea name="captains" placeholder="Leave blank until captain assignments are confirmed">${esc((state.captains||[]).join('\n'))}</textarea></label>
 <label>Starting purse per team (₹)<input name="budget" type="number" min="1" value="${state.budget}" required></label>
 <label>Player CSV (optional)<input type="file" name="file" accept=".csv"></label>
 <p>Classic: use Name, Skill, Base (rupees). HPL #3: import at least 36 auction players, or export Player Roster from the captain sheet (captain rows excluded automatically). All auction players start at ₹1 lakh. Confirm permission before displaying the roster on a shared public URL. Contact details are never imported.</p>
 <label class="flex"><input type="checkbox" required> Replace current auction</label><button class="primary">Start auction</button><p role="alert"></p></form>`)
}
function addPlayers(){
 modal('Add auction players',`<form id="addPlayers"><p>Add any number of new eligible players before bidding starts. All enter the pool. Squad targets increase after every four additions; surplus players will remain unsold once squads fill.</p>
 <label>New players CSV (no existing names)<input required type="file" name="file" accept=".csv"></label>
 <button class="primary">Add players</button><p role="alert"></p></form>`)
}
function pastStats(){
 modal('Import past HPL stats',`<form id="pastStats"><p>Optional. Import a CSV of actual historical statistics with exact player names. Empty values are not shown; players with no source stats remain blank. This is only available before the auction starts.</p><p>Columns: Player, Season, Matches, Batting Innings, Runs, Balls Faced, Fours, Sixes, Highest, Strike Rate, Batting Average, Wickets, Bowling Overs, Economy, Best Wickets, Fielding Dismissals, Catches, MVP Points, MVP Rank.</p><label>Past HPL stats CSV<input required type="file" name="file" accept=".csv"></label><button class="primary">Import stats</button><p role="alert"></p></form>`)
}
async function registrationRequest(body){
 check(live&&syncEnabled&&key,'Sign in as auctioneer')
 const res=await fetch('./api/registration-sync',{cache:'no-store',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
 const data=await res.json()
 if(!res.ok)throw Error(data.error||'Registration sync failed')
 return data
}
async function loadRegistration(){
 if(!key||regBusy)return
 try{
  registration=await registrationRequest()
  if(state&&!dialog.open)render()
 }catch{if(!registration)registration={status:'error',registrationCount:null,pending:[],error:'Registration status unavailable; use manual CSV'}}
}
function showRegistration(){
 const r=registration||{pending:[],status:'waiting'}
 const open=!!state&&rosterOpen(state)&&!r.locked
 const top=`<div class="registration-summary"><div><strong>${r.registrationCount??'—'}</strong><span>Sheet registrations</span></div><div><strong>${r.rosterTotal??(state.pool.length+(state.captains||[]).length)}</strong><span>Active roster</span></div><div><strong>${(r.invalidCount||0)+(r.duplicateNames?.length||0)}</strong><span>Review issues</span></div></div>`
 const issues=[r.error, r.invalidCount?String(r.invalidCount)+' invalid or underage rows withheld':null,r.duplicateNames?.length?String(r.duplicateNames.length)+' duplicate names withheld — resolve on source sheet':null,r.missingExisting?.length?String(r.missingExisting.length)+' existing names not exactly matched; existing roster retained':null].filter(Boolean)
 const source=`<p>${r.lastSuccessful?'Last successful read: '+esc(new Date(r.lastSuccessful).toLocaleString()):'No successful read yet.'} Valid new registrations automatically enter the eligible auction pool while roster is open.</p>`
 modal('Registration sync',top+source+(issues.length?'<div class="registration-warning">'+issues.map(x=>'<p>'+esc(x)+'</p>').join('')+'</div>':'')+(open?'<p>Every valid registration enters the auction; equal squads of '+(targetSlots(state)+1)+' (including captain) leave '+(state.pool.length%4)+' possible unsold replacements after all squads fill.</p>':'<p>Registrations are locked; no automatic additions or removals.</p>')+`<div class="flex">${button('reg-sync','Sync now','',!open)}${button('reg-lock','Lock registrations','',!open)}</div>`)
}
async function openRegistration(){
 await loadRegistration()
 showRegistration()
}
async function syncRegistration(){
 if(regBusy)return
 regBusy=true
 try{registration=await registrationRequest({kind:'sync'});const updated=await api();if(updated.version>state.version)accept(updated);showRegistration()}
 catch(err){toast(err.message)}
 finally{regBusy=false}
}
async function finalizeRegistration(){
 if(regBusy)return
 regBusy=true
 try{
  const result=await registrationRequest({kind:'lock',version:state.version})
  registration=result.review;accept(result.state);toast('Registration roster locked')
 }catch(err){toast(err.message)}
 finally{regBusy=false}
}
function auditPage(){
 const actions=['bid','back','sold','unsold','undo','pick','recall','allocate','resetRehearsal','setup','addPlayers','registrationSync','importPastStats','lockRoster']
 const count=auditData?.total??0,matching=auditData?.matching??0,bk=auditData?.backup
 const rows=(auditData?.events||[]).map(r=>`<tr><td>${esc(new Date(r.timestamp).toLocaleString())}<small class="audit-timestamp">${esc(r.timestamp)}</small></td><td>${r.run}</td><td>${esc(r.action)}</td><td>${esc(r.player??'—')}</td><td>${esc(r.team??'—')}</td><td>${r.amount==null?'—':num(r.amount)}</td><td>${r.purseAfter==null?'—':num(r.purseAfter)}</td><td>${esc(r.outcome)}<details><summary>Details</summary><pre>${esc(JSON.stringify(r.details,null,2))}</pre></details></td><td>${r.version}</td></tr>`).join('')
 return `<article class="audit-panel"><div class="panel-head"><div><h2>Private audit trail</h2><p>Only the signed-in auctioneer can see this ledger. Rehearsal resets preserve previous runs. Records start from the audit-enabled version.</p></div><span class="badge">${count} total events</span></div>
 <div class="audit-filters"><label>Action<select id="audit-action"><option value="">All actions</option>${actions.map(a=>`<option value="${a}" ${auditAction===a?'selected':''}>${esc(a)}</option>`).join('')}</select></label><label>Run number<input id="audit-run" type="number" min="1" placeholder="All runs" value="${esc(auditRun)}"></label>${button('audit-filter','Apply filter')}${button('audit-refresh','Refresh')}${button('audit-export','Export full audit CSV','primary',auditExporting)}</div>
 ${bk?`<div class="backup-status"><strong>Independent Google Sheet backup: ${esc(bk.status)}</strong>${bk.status!=='disabled'?` · ${bk.pending??0} events pending${bk.lastSuccess?' · last success '+esc(new Date(bk.lastSuccess).toLocaleString()):''}${bk.error?' · '+esc(bk.error):''}`:''}</div>`:''}
 <p>${matching} matching · ${auditData?.events?.length||0} loaded · ${auditPaged?'Auto-refresh paused while browsing older events.':'Refreshes every 5 seconds.'}</p>${auditError?'<p role="alert">'+esc(auditError)+'</p>':''}
 <div class="audit-scroll"><table class="audit-table"><thead><tr>${['Time (local / UTC)','Run','Action','Player','Team','Bid / price','Purse after','Outcome','Version'].map(c=>'<th>'+c+'</th>').join('')}</tr></thead><tbody>${rows||'<tr><td colspan="9">No audit events loaded.</td></tr>'}</tbody></table></div>
 ${button('audit-more','Load older events','',!auditData?.nextBefore||auditBusy)}</article>`
}
async function auditRequest(before=null,filtered=true){
 check(live&&key,'Sign in as auctioneer')
 const token=key,params=new URLSearchParams({limit:'100'})
 if(before!==null)params.set('before',String(before))
 if(filtered&&auditAction)params.set('action',auditAction)
 if(filtered&&auditRun)params.set('run',auditRun)
 const res=await fetch('./api/audit?'+params.toString(),{cache:'no-store',headers:{Authorization:'Bearer '+token}})
 if(!res.ok)throw Error('Audit unavailable ('+res.status+')')
 const data=await res.json()
 check(key===token&&!!key,'Auctioneer signed out')
 return data
}
async function loadAudit(more=false,automatic=false){
 if(auditBusy||!live||!key||page!=='audit'||automatic&&auditPaged)return
 auditBusy=true
 try{
  const next=await auditRequest(more?auditData?.nextBefore:null)
  if(page!=='audit'||!key)return
  const changed=more||JSON.stringify(next)!==JSON.stringify(auditData)
  auditData=more?{...next,events:[...(auditData?.events||[]),...next.events]}:next
  auditPaged=more;auditError='';auditBusy=false
  if(changed||!automatic)render()
 }catch(e){auditError=e.message;if(page==='audit'&&key)render()}
 finally{auditBusy=false}
}
function csvCell(value){
 const str=String(value??'')
 return '"'+(typeof value==='string'&&/^(?:\s*[=+@-]|[\t\r\n])/.test(str)?"'"+str:str).replace(/"/g,'""')+'"'
}
async function exportAudit(){
 if(auditExporting||!key)return
 auditExporting=true;render()
 try{
  const rows=[];let before=null
  do{
   const data=await auditRequest(before,false)
   rows.push(...data.events);before=data.nextBefore
  }while(before!==null)
  const columns=['Timestamp UTC','Run','Version','Event ID','Action','Player','Team','Bid or price INR','Purse before INR','Purse after INR','Outcome','Details JSON']
  const csv=[columns,...rows.reverse().map(r=>[r.timestamp,r.run,r.version,r.id,r.action,r.player,r.team,r.amount,r.purseBefore,r.purseAfter,r.outcome,JSON.stringify(r.details)])].map(row=>row.map(csvCell).join(',')).join('\r\n')
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='HPL-audit.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }catch(e){toast(e.message)}
 finally{auditExporting=false;if(page==='audit'&&key)render()}
}
function resetRehearsal(){
 if(!editor()||!season3(state))return
 modal('Reset rehearsal?',`<form id="resetRehearsal"><p>This clears ALL bids, sales, unsold results and pass progress for the shared room. Purse balances return to their configured amounts. Players, captains, skills, historical statistics, teams and the private audit trail are preserved. A new rehearsal run begins and registration sync reopens.</p><label><input type="checkbox" name="reset-confirm" value="yes" required> I understand and want to reset this rehearsal.</label><button class="primary">Confirm reset rehearsal</button><p role="alert"></p></form>`)
}


function download(){
 const rows=[['ID','Name','Skill','Base','Status','Team','Price'],...state.pool.map((p,i)=>{
 const r=state.results.find(r=>r.id===i)
 return [i+1,p.name,p.role,p.base,!r?'Available':r.price?'Sold':'Unsold',state.names[r?.team]||'',r?.price||0]
 })]
 const csv=rows.map(row=>row.map(x=>'"'+String(x).replace(/^(?=[=+@\-\t\r])/,"'").replace(/"/g,'""')+'"').join(',')).join('\r\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='HPL-results.csv';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const f=e.target,d=new FormData(f)
 try{
 if(f.id==='viewerLogin'){
  const token=d.get('key'),access=await requestAccess(token)
  if(access.role==='auctioneer')key=token
  await enterRoom();return
 }
 if(f.id==='login'){
 const token=d.get('key')
 if(privateAccess){const access=await requestAccess(token);check(access.role==='auctioneer','Auctioneer key required')}
 await api({kind:'login'},token);key=token;dialog.close();render();if(syncEnabled)void loadRegistration()
 }
 if(f.id==='resetRehearsal'){
 check(d.get('reset-confirm')==='yes','Confirm rehearsal reset');await act('resetRehearsal',{confirm:'RESET REHEARSAL'});return
 }
 if(f.id==='pastStats'){
 const file=f.elements.file.files[0];check(file&&file.size>0&&file.size<500000,'Choose a statistics CSV')
 await act('importPastStats',{rows:readPastStatsCSV(await file.text())})
 }
 if(f.id==='addPlayers'){
 const file=f.elements.file.files[0]
 check(file&&file.size>0&&file.size<500000,'Choose a new-player CSV')
 await act('addPlayers',{players:readCSV(await file.text(),'hpl3')})
 }
 if(f.id==='setup'){
 const file=f.elements.file.files[0]
 check(!file||file.size>0,'The selected CSV file is empty. Choose another file or clear the selection.')
 check(!file||file.size<500000,'CSV too large')
 const season=d.get('season')||'classic'
 const players=file?readCSV(await file.text(),season):state.pool
 await act('setup',{season,players,budget:Number(d.get('budget')),names:d.get('teams').split('\n').map(n=>n.trim()).filter(Boolean),captains:String(d.get('captains')||'').split('\n').map(n=>n.trim()).filter(Boolean)})
 }
 }catch(err){f.querySelector('[role=alert]').textContent=err.message}
})
document.addEventListener('input',e=>{
 if(e.target.id==='filter'||e.target.type==='search')filterPlayers()
})
function filterPlayers(){
 const role=$('#filter').value,query=$('[type=search]').value.toLowerCase()
 document.querySelectorAll('.player').forEach(el=>{
   const p=state.pool[el.dataset.id]
   el.hidden=!!(role&&role!==p.role)||!p.name.toLowerCase().includes(query)
 })
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]')
 if(!b)return
 e.preventDefault()
 const a=b.dataset.act,s=state
 if(Object.prototype.hasOwnProperty.call(tabs,a)){if(a==='audit'&&(!live||!key))return;page=a;render();if(a==='audit')void loadAudit();return}
 if(a==='reset-rehearsal'){resetRehearsal();return}
 if(a==='audit-filter'){auditAction=$('#audit-action').value;auditRun=$('#audit-run').value;auditPaged=false;void loadAudit();return}
 if(a==='audit-refresh'){auditPaged=false;void loadAudit();return}
 if(a==='audit-more'){if(auditData?.nextBefore)void loadAudit(true);return}
 if(a==='audit-export'){void exportAudit();return}
 if(a==='close')dialog.close()
 if(a==='project'){page='room';project=!project;render()}
 if((a==='minus'||a==='plus')&&!season3(s)){
 const input=$('[name=price]')
 input.value=Math.max(Number(input.min),Number(input.value)+(a==='plus'?50000:-50000))
 }
 if(a==="shuffle"){const pool=s.queue.length>1?s.queue.slice(1):s.queue;act("pick",{id:pool[Math.floor(Math.random()*pool.length)]})}
 if(a.startsWith('pick-'))act('pick',{id:Number(a.slice(5))})
 if(a.startsWith('bid-')&&$('#bid').reportValidity())act('bid',{team:Number(a.slice(4)),price:Number($('[name=price]').value)})
 if(a==='back')act('back')
 if(a==='allocate')modal('Allocate remaining players',`<p>After the second pass, allocate unsold players at ₹1 lakh in a randomly drawn rotating team order until every squad is full, skipping full squads. Any surplus remains unsold for replacements.</p>${button('confirm-allocate','Confirm allocation','primary')}`)
 if(a==='confirm-allocate'){
  const order=s.names.map((_,i)=>i)
  for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
  const playerOrder=s.results.filter(r=>r.team===null).map(r=>r.id)
  for(let i=playerOrder.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[playerOrder[i],playerOrder[j]]=[playerOrder[j],playerOrder[i]]}
  act('allocate',{order,playerOrder});return
 }
 if(['sold','unsold','undo','recall'].includes(a)){
 const last=s.bids[s.bids.length-1],name=esc(s.pool[s.queue[0]]?.name)
 const prompts={
  sold:()=>['Sell '+name+'?',`${esc(s.names[last.team])} pays ${num(last.price)}.`,'Sell for '+num(last.price)],
  unsold:()=>['Mark '+name+' unsold?','You can recall unsold players later from History.','Mark unsold'],
  undo:()=>['Undo the latest result?',`${esc(s.pool[s.results.find(r=>!r.autoUnallocated).id].name)} goes back on the block.`,'Undo result'],
  recall:()=>['Recall unsold players?','Every unsold player returns to the queue.','Recall unsold']
 }
 const [title,body,confirmLabel]=prompts[a]()
 modal(title,`<p>${body}</p>${button('confirm-'+a,confirmLabel,'primary')}`)
 }
 if(a.startsWith('confirm-'))act(a.slice(8))
 if(a==='export')download()
 if(a==='account')modal(live?'Auction access':'Local auction',`<p>${live?'Viewers follow this auction automatically.':'The demo starts with sample players and results. Changes stay in this browser. Start a new auction to use your own roster.'}</p>${editor()?button('setup','New auction','primary')+(rosterOpen(s)?button('addPlayers','Add players before auction')+button('pastStats','Import past HPL stats'): '')+button('export','Export CSV')+(live?button('logout','Sign out of auctioneer'):'')+(live&&privateAccess?button('viewerLogout','Exit private room'):''):'<form id="login"><label>Auctioneer key<input required type="password" name="key"></label><button class="primary">Sign in</button><p role="alert"></p></form>'+(privateAccess?button('viewerLogout','Exit private room'):'')}`)
 if(a==='registration')void openRegistration()
 if(a==='reg-sync')void syncRegistration()
 if(a==='reg-lock')modal('Lock registrations',`<p>Lock the current eligible roster of ${state.pool.length} auction players and ${state.captains?.length||0} captains. No further registrations will enter the pool for this auction.</p>${button('reg-confirm-lock','Confirm roster lock','primary')}`)
 if(a==='reg-confirm-lock')void finalizeRegistration()
 if(a==='setup')setup()
 if(a==='addPlayers')addPlayers()
 if(a==='pastStats')pastStats()
 if(a==='logout'){key='';registration=null;auditData=null;page='room';dialog.close();render()}
 if(a==='viewerLogout'){key='';registration=null;auditData=null;page='room';fetch('./api/access',{method:'DELETE',cache:'no-store'}).then(r=>{if(r.ok)location.reload();else toast('Could not sign out. Try again.')}).catch(()=>toast('Could not sign out. Try again.'))}
})
function watchRoom(push){
 // Per tab, limit Cloudflare to one connection attempt per minute and
 // at most one fallback read per 30s, even across network and tab events.
 let socket, nextConnect=0, lastRead=Date.now(), reading=false
 function receive(s){
   if(locked||!state||s.version<state.version)return
   if(s.version>state.version||offline){
     offline=false
     accept(s)
   }
 }
 function connect(now){
   nextConnect=now+60000
   try{
     const url=new URL('/api/live',location.href)
     url.protocol=location.protocol==='https:'?'wss:':'ws:'
     const ws=new WebSocket(url)
     socket=ws
     ws.onmessage=e=>{
       if(socket!==ws)return
       const s=JSON.parse(e.data)
       setDelayed(false)
       lastRead=Date.now()
       receive(s)
     }
     ws.onclose=()=>{
       if(socket===ws){socket=null;setDelayed(true)}
     }
   }catch{socket=null;setDelayed(true)}
 }
 function setDelayed(value){
   if(delayed===value)return
   delayed=value
   const badge=$('.badge')
   if(badge)badge.textContent=connectionLabel()
 }
 async function tick(){
   if(document.hidden)return
   if(locked){socket?.close();socket=null;return}
   const now=Date.now()
   if(push&&now>=nextConnect&&socket?.readyState!==1){
     socket?.close()
     connect(now)
   }
   const interval=socket?.readyState===1?60000:30000
   if(busy||reading||(push&&now-lastRead<interval))return
   if(push&&socket?.readyState!==1)setDelayed(true)
   reading=true
   lastRead=now
   try{
     const s=await api()
     // A silently stalled socket may still report OPEN.
     if(socket&&state&&s.version>state.version)socket.close()
     receive(s)
   }catch(error){
     if(error.status===401||error.status===503&&privateAccess){socket?.close();socket=null;lockRoom()}
     else if(!offline){offline=true;render()}
   }finally{reading=false}
 }
 setInterval(tick,10000)
 if(!push)return
 tick()
 document.addEventListener('visibilitychange',tick)
 window.addEventListener('online',tick)
}
async function start(){
 try{
 live=location.protocol!=='file:'&&location.pathname==='/'&&!location.search.includes('demo')&&document.querySelector('meta[name=shared]')!==null
 if(live){privateAccess=document.querySelector('meta[name=private-access]')!==null;syncEnabled=document.querySelector('meta[name=registration-sync]')!==null;await enterRoom();setInterval(()=>{if(page==='audit'&&key&&!locked)void loadAudit(false,true)},5000);if(syncEnabled)regTimer=setInterval(()=>{if(key&&!busy&&!locked&&state&&rosterOpen(state))void loadRegistration()},30000)}
 else{state=loadLocal();render();window.addEventListener('storage',e=>{if(e.key===localKey)accept(loadLocal())})}
 }catch(error){if(live&&error.status===401){lockRoom();return}console.error(error);app.textContent='Cannot open auction. Check the connection and browser storage, then reload.'}
}
start()
