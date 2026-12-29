import {change,teams,balance,sample,points,check} from './engine.js'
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
const colors=['#325ce4','#773fd6','#dc423e','#e77b0b','#058573','#b63282']
function crest(i){
 const design=['M5 8l4 7 3-5 3 5 4-7-4 11-3-4-3 4z','M13 4L7 14h5l-2 7 8-11h-5z','M12 5l2 5 5 .5-4 3 1 5-4-3-4 3 1-5-4-3 5-.5z','M5 14h14l-4 3H9zM8 13a4 4 0 0 1 8 0M11 5h2v3h-2zM5 8l3 1-1 2zM19 8l-3 1 1 2z'][i%4]
 return `<svg class="crest" viewBox="0 0 24 25" style="color:${colors[i%6]}"><path fill="currentColor" d="M12 1L22 4 21 15 18 20 12 24 6 20 3 15 2 4Z"/><path opacity=".22" d="M12 1L22 4 21 15 18 20 12 24Z"/><path fill="white" d="${design}"/></svg>`
}
const tabs={room:'Auction room',players:'Players',teams:'Teams',history:'History'}
let state,live=false,key='',page='room',project=false,selected=-1,busy=false,timer,offline=false,delayed=false
const connectionLabel=()=>offline?'Offline':!live?'Demo':delayed?'30s refresh':'Live'
const localKey="hpl-inr-v1"
function toast(msg){
 $('#toast').textContent=msg
 clearTimeout(timer)
 timer=setTimeout(()=>$('#toast').textContent='',3500)
}
const editor=()=>!live||!!key
function modal(title,body){
 dialog.innerHTML=`<div class="row"><h2>${title}</h2>${button('close',icon('close')+'<span>Close</span>','link')}</div>${body}`
 dialog.showModal()
}
function render(){
 const s=state
 const oldSearch=page==='players'&&$('[type=search]')
 const oldRole=page==='players'&&$('#filter')
 const focused=document.activeElement
 const sold=s.results.filter(r=>r.team!==null).length
 const count=s.results.length
 const progress=count/s.pool.length*100
 app.innerHTML=`<header><div class="wrap row">
 <div class="brand"><strong>HPL</strong><b>Horizon<br>Premiere League</b></div>
 ${project?'':`<nav>${Object.entries(tabs).map(([k,v])=>button(k,icon(k)+v,k===page?'active':'')).join('')}</nav>`}
 ${button('account','<i class="avatar">'+(editor()?'A':'V')+'</i>'+(editor()?'Auctioneer':'Viewer')+icon('down'),'account')}
 </div></header>
 <main class="wrap">
 <div class="row title"><h1>${project?'Auction display':tabs[page]} <small class="badge">${connectionLabel()}</small></h1>
 <div class="flex">${!project&&page==='room'&&editor()?button('shuffle',icon('shuffle')+'Random pick','plain',!!s.bids.length||!s.queue.length):''}
 ${button('project',icon('screen')+(project?'Exit display':'Display mode'),'plain')}</div></div>
 ${page==='room'?`<div class="grid"><section>${hero()}${editor()&&!project&&s.queue.length?controls():''}
 <article><h2>${icon('list')} Auction progress <span class="tail">${count} / ${s.pool.length} players</span></h2>
 <div class="track"><div style="width:${progress}%"></div></div>
 <div class="row legend"><span>Sold <b>${sold}</b></span><span>Unsold <b>${count-sold}</b></span><span>Remaining <b>${s.queue.length}</b></span></div></article>
 </section><aside>${purses()}<article><h2>${icon('history')} Recent sales ${project?'':button('history','View all '+icon('arrow'),'tail link')}</h2>
 ${results(s.results.filter(r=>r.team!==null).slice(0,4))}</article></aside></div>`:other()}
 </main>`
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
function hero(){
 const s=state,id=s.queue[0],p=s.pool[id],last=s.bids[s.bids.length-1]
 if(!p)return `<article class="hero"><h1>Auction complete</h1>${button('export','Export results')}${editor()&&!project&&s.results.some(r=>r.team===null)?button('recall','Recall unsold'):''}</article>`
 return `<article class="hero">
 <div class="eyebrow"><i></i> ON THE BLOCK <span> / </span> PLAYER #${String(id+1).padStart(2,'0')}</div>
 <h1>${esc(p.name)}</h1>
 <div class="tags">${[p.role,p.position,p.keeper==='Yes'?'Wicket keeper':''].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join('')}</div>
 <div class="stats">${[['Batting',p.bat],['Bowling',p.bowl],['Style',p.type]].filter(([,v])=>v&&v!=='NA'&&v!=='None').map(([k,v])=>`<div>${k}<b>${esc(v)}</b></div>`).join('')}</div>
 <div class="score"><div>Base price<b>${num(p.base)}</b></div><div>Current bid<b>${last?num(last.price):'—'}</b></div>
 ${last?`<div>Leading team<b>${esc(s.names[last.team])}</b></div>`:''}</div></article>`
}
function controls(){
 const s=state,last=s.bids[s.bids.length-1],min=last?last.price+50000:s.pool[s.queue[0]].base
 return `<article><h2>${icon('room')} Bid controls ${button('back',icon('back')+'Undo bid','link tail',!last)}</h2>
 <form id="bid"><label>Team<select name="team" required><option value="">Select team</option>${s.names.map((n,t)=>`<option value="${t}" ${selected===t?'selected':''} ${last?.team===t||balance(s,t)<min?'disabled':''}>${esc(n)}</option>`).join('')}</select></label>
 <label>Bid amount (₹)<div class="amount">${button('minus','−')}<input name="price" aria-label="Bid amount" type="number" required min="${min}" value="${min}">${button('plus','+')}</div></label>
 <button class="primary">Place bid</button></form>
 <p class="hint">Bid step ₹50,000 · Starting purse ${num(s.budget)} per team</p><div class="actions">${button('sold',icon('check')+'Mark sold','sell',!last)}${button('unsold',icon('next')+'Mark unsold','',!!last)}</div></article>`
}
function purses(){
 const s=state
 return `<article><h2>${icon('purse')} Team purses ${project?'':button('teams','View teams '+icon('arrow'),'tail link')}</h2>
 ${s.names.map((n,t)=>{
 const cash=balance(s,t)
 return `<div class="team">${crest(t)}<div><div class="row"><b>${esc(n)}</b><b>${num(cash)}</b></div>
 <div class="track"><div style="background:${colors[t%6]};width:${cash/s.budget*100}%"></div></div>
 <div class="row muted"><span>${s.results.filter(r=>r.team===t).length} players</span>${num(s.budget-cash)} spent</div></div></div>`
 }).join('')}</article>`
}
function results(rows){
 return rows.map(r=>{
 const p=state.pool[r.id]
 return `<div class="result"><i class="avatar">${esc(p.name.split(/\s+/).map(w=>w[0]).join('').slice(0,2))}</i><div><b>${esc(p.name)}</b><div class="muted">${esc(state.names[r.team]??'Unsold')}</div></div><b class="tail">${r.price?num(r.price):'—'}</b></div>`
 }).join('')||'<p>No results yet.</p>'
}
function other(){
 const s=state
 if(page==='teams')return `<div class="squads">${s.names.map((n,i)=>`<article><h2>${crest(i)}${esc(n)}</h2><p>${num(balance(s,i))} available</p>${results(s.results.filter(r=>r.team===i))}</article>`).join('')}</div>`
 if(page==='history')return `<article><div class="flex">${button('export','Export CSV')}${editor()?button('undo','Undo latest result','',!s.results.length||!!s.bids.length)+button('recall','Recall unsold','',!!s.bids.length||!s.results.some(r=>r.team===null)):''}</div>${results(s.results)}</article>`
 return `<article><div class="flex"><input type="search" placeholder="Find a player" aria-label="Find a player"><select aria-label="Filter role" id="filter"><option value="">All roles</option>${[...new Set(s.pool.map(p=>p.role))].map(r=>'<option>'+esc(r)+'</option>').join('')}</select></div>
 ${[...s.queue,...s.results.map(r=>r.id)].map(i=>{
 const p=s.pool[i],r=s.results.find(r=>r.id===i)
 return `<div class="result player" data-id="${i}"><b>#${i+1}</b><div><b>${esc(p.name)}</b><div class="muted">${esc(p.role)} · ${num(p.base)}</div></div><div class="tail">${r?esc(s.names[r.team]??'Unsold'):s.queue[0]===i?'On the block':editor()?button('pick-'+i,'Pick','',!!s.bids.length):'Available'}</div></div>`
 }).join('')}</article>`
}
async function api(data,token=key){
 const res=await fetch('./api/state',{cache:'no-store',signal:data?undefined:AbortSignal.timeout?.(15000),...(data?{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})
 if(!res.ok)throw Error(await res.text())
 return res.json()
}
function loadLocal(){return JSON.parse(localStorage.getItem(localKey))||sample()}
function accept(s){
 if(s.version<state.version)return
 state=s
 selected=-1
 dialog.close()
 render()
}
async function act(kind,params={}){
 if(busy)return
 busy=true
 try{
 const a={kind,...params,version:state.version}
 const s=live?await api(a):change(loadLocal(),a)
 if(!live)localStorage.setItem(localKey,JSON.stringify(s))
 if(kind==='pick')page='room'
 accept(s)
 if(['sold','unsold','setup','undo','recall'].includes(kind))toast('Auction updated')
 }catch(e){dialog.close();toast(e.message)}
 finally{busy=false}
}
function setup(){
 modal('New auction',`<form id="setup"><p>This replaces all results. Export the history first. Only upload players who agree to public display.</p>
 <label>Teams, one per line<textarea required name="teams">${esc(state.names.join('\n'))}</textarea></label>
 <label>Starting purse per team (₹)<input name="budget" type="number" min="1" value="${state.budget}" required></label>
 <label>Player CSV (optional)<input type="file" name="file" accept=".csv"></label>
 <p>Use the original HPL CSV or a simple CSV with Name, Skill, Base (rupees) columns. Leave blank to reuse the current pool. Contact details stay on this device.</p>
 <label class="flex"><input type="checkbox" required> Replace current auction</label><button class="primary">Start auction</button><p role="alert"></p></form>`)
}
function readCSV(text){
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
 if(f.id==='bid')await act('bid',{team:Number(d.get('team')),price:Number(d.get('price'))})
 if(f.id==='login'){
 await api({kind:'login'},d.get('key'));key=d.get('key');dialog.close();render()
 }
 if(f.id==='setup'){
 const file=f.elements.file.files[0]
 check(!file||file.size>0,'The selected CSV file is empty. Choose another file or clear the selection.')
 check(!file||file.size<500000,'CSV too large')
 const players=file?readCSV(await file.text()):state.pool
 await act('setup',{players,budget:Number(d.get('budget')),names:d.get('teams').split('\n').map(n=>n.trim()).filter(Boolean)})
 }
 }catch(err){f.querySelector('[role=alert]').textContent=err.message}
})
document.addEventListener('input',e=>{
 if(e.target.name==='team')selected=e.target.value===''?-1:Number(e.target.value)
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
 if(Object.prototype.hasOwnProperty.call(tabs,a)){page=a;render();return}
 if(a==='close')dialog.close()
 if(a==='project'){page='room';project=!project;render()}
 if(a==='minus'||a==='plus'){
 const input=$('[name=price]')
 input.value=Math.max(Number(input.min),Number(input.value)+(a==='plus'?50000:-50000))
 }
 if(a==="shuffle"){const pool=s.queue.length>1?s.queue.slice(1):s.queue;act("pick",{id:pool[Math.floor(Math.random()*pool.length)]})}
 if(a.startsWith('pick-'))act('pick',{id:Number(a.slice(5))})
 if(a==='back')act('back')
 if(['sold','unsold','undo','recall'].includes(a)){
 const last=s.bids[s.bids.length-1],name=esc(s.pool[s.queue[0]]?.name)
 modal('Confirm result',`<p>${a==='sold'?'Sell '+name+' to '+esc(s.names[last.team])+' for '+num(last.price)+'?':a==='unsold'?'Mark '+name+' unsold?':a==='undo'?'Reopen '+esc(s.pool[s.results[0].id].name)+' and reverse the latest result?':'Return all unsold players to the queue?'}</p>${button('confirm-'+a,'Confirm','primary')}`)
 }
 if(a.startsWith('confirm-'))act(a.slice(8))
 if(a==='export')download()
 if(a==='account')modal(live?'Auction access':'Local auction',`<p>${live?'Viewers follow this auction automatically.':'The demo starts with sample players and results. Changes stay in this browser. Start a new auction to use your own roster.'}</p>${editor()?button('setup','New auction','primary')+button('export','Export CSV')+(live?button('logout','Sign out'):''):'<form id="login"><label>Auctioneer key<input required type="password" name="key"></label><button class="primary">Sign in</button><p role="alert"></p></form>'}`)
 if(a==='setup')setup()
 if(a==='logout'){key='';dialog.close();render()}
})
function watchRoom(push){
 // Per tab, limit Cloudflare to one connection attempt per minute and
 // at most one fallback read per 30s, even across network and tab events.
 let socket, nextConnect=0, lastRead=Date.now(), reading=false
 function receive(s){
   if(s.version<state.version)return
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
     if(socket&&s.version>state.version)socket.close()
     receive(s)
   }catch{
     if(!offline){offline=true;render()}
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
 state=live?await api():loadLocal()
 render()
 if(!live)window.addEventListener('storage',e=>{if(e.key===localKey)accept(loadLocal())})
 else watchRoom(document.querySelector('meta[name=shared]').content==='push')
 }catch(error){console.error(error);app.textContent='Cannot open auction. Check the connection and browser storage, then reload.'}
}
start()
