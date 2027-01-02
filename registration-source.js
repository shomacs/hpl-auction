import {csvRows,HPL3} from './docs/engine.js'
export const normalize=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ')
export const blankReview=()=>({status:'waiting',registrationCount:null,lastChecked:null,lastSuccessful:null,pending:[],addedCount:0,invalidCount:0,duplicateNames:[],missingExisting:[],error:null})
const MAX_BYTES=512000,MAX_ROWS=500
function requireValue(ok,message){if(!ok)throw Error(message)}
export function registrationSource(sheetId,gid){
 requireValue(typeof sheetId==='string'&&/^[A-Za-z0-9_-]{20,100}$/.test(sheetId),'Invalid HPL_SHEET_ID')
 requireValue(typeof gid==='string'&&/^\d{1,12}$/.test(gid),'Invalid HPL_SHEET_GID')
 return 'https://docs.google.com/spreadsheets/d/'+sheetId+'/gviz/tq?gid='+gid+'&tqx=out:csv&tq=select%20B%2CD%2CF%2CG%2CH%2CI%2CJ%2CK%2CL%20where%20B%20is%20not%20null&headers=1'
}
export function parseRegistrations(text){
 const {headers,rows}=csvRows(text)
 const prefix=['name','age','which dates','what is your primary playing role','preferred batting position','how would you rate your batting skill','bowling skill level','preferred bowling style','wicketkeeping ability']
 requireValue(headers.length===9&&prefix.every((p,i)=>normalize(headers[i]).startsWith(p)),'Unexpected registration sheet columns; use manual CSV while the source is checked')
 requireValue(rows.length<=MAX_ROWS,'Registration source exceeds supported size')
 const counts=new Map(),valid=[],invalidNames=new Set()
 let invalidCount=0
 for(const row of rows){
  const [raw,age,dates,role,position,bat,bowl,type,keeper]=row
  const name=String(raw??'').trim(),id=normalize(name)
  if(id)counts.set(id,(counts.get(id)||0)+1)
  const fields=[role,position,bat,bowl,type,keeper]
  if(row.length!==headers.length||!name||name.length>55||!role||!age||!Number.isInteger(Number(age))||Number(age)<16||fields.some(v=>typeof v!=='string'||v.length>100)){
   invalidCount++;if(id)invalidNames.add(id);continue
  }
  const days=['23','24','30','31'].filter(d=>new RegExp('\\b'+d+'\\s+(?:January|Jan)\\b','i').test(dates))
  valid.push({name,role,position,bat,bowl,type,keeper,base:HPL3.base,availability:days.join(' Jan, ')+(days.length?' Jan':'')||'None listed'})
 }
 const duplicateNames=[...counts].filter(([,n])=>n>1).map(([id])=>id)
 const eligible=valid.filter(p=>counts.get(normalize(p.name))===1&&!invalidNames.has(normalize(p.name)))
 return {registrationCount:rows.length,eligible,invalidCount,duplicateNames,seen:[...counts.keys()]}
}
export async function fetchText(url,fetchImpl){
 const res=await fetchImpl(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Accept:'text/csv','Cache-Control':'no-cache'}})
 requireValue(!(res.status>=300&&res.status<400),'Registration source redirected; check sheet access')
 requireValue(res.ok,'Registration sheet unavailable or not readable; check access or use manual CSV')
 requireValue((res.headers.get('content-type')||'').toLowerCase().includes('csv'),'Registration sheet did not return CSV; check access or use manual CSV')
 const claimed=Number(res.headers.get('content-length')||0)
 requireValue(claimed<=MAX_BYTES,'Registration CSV too large')
 const reader=res.body?.getReader()
 requireValue(reader,'Empty registration response')
 let bytes=0
 const chunks=[]
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break
   bytes+=value.length;requireValue(bytes<=MAX_BYTES,'Registration CSV too large')
   chunks.push(value)
  }
 }finally{await reader.cancel().catch(()=>{})}
 const all=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length}
 return new TextDecoder().decode(all)
}
