import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {homedir} from 'node:os'
import worker, {Auction} from './worker.js'
import {createRegistrationSync} from './registration-sync.mjs'

const port = Number(process.env.PORT || 8040)
const origin = 'http://127.0.0.1:' + port
const key = process.env.AUCTION_KEY || randomBytes(24).toString('hex')
const db = new DatabaseSync(process.env.HPL_DB || join(homedir(), '.hpl-local.sqlite'))
const registrationEnabled=process.env.HPL_SHEET_ID!==undefined||process.env.HPL_SHEET_GID!==undefined
const registration=registrationEnabled?createRegistrationSync({db,sheetId:process.env.HPL_SHEET_ID,gid:process.env.HPL_SHEET_GID,key}):null
const security={LOCAL_ONLY:true,REGISTRATION_SYNC:registrationEnabled,AUCTION_KEY:key,...(process.env.VIEWER_KEY!==undefined?{VIEWER_KEY:process.env.VIEWER_KEY}:{})}
const room = new Auction({storage:{sql:{
  exec(query,...args) {
    const rows = db.prepare(query).all(...args)
    return {toArray:()=>rows}
  }
}}},security)
const types = new Map([['/','text/html'],['/style.css','text/css'],['/app.js','text/javascript'],
  ['/engine.js','text/javascript'],['/brand.js','text/javascript'],['/cricket.webp','image/webp'],
  ['/fonts/archivo.woff2','font/woff2'],['/fonts/archivo-rupee.woff2','font/woff2']])
const env = {
  ...security,
  AUCTION:{idFromName:name=>name,get:()=>room},
  ASSETS:{async fetch(req) {
    const path = new URL(req.url).pathname
    if (!types.has(path)) return new Response('Missing asset',{status:404})
    const file = new URL('./docs'+(path==='/'?'/index.html':path),import.meta.url)
    return new Response(await readFile(file),{headers:{'content-type':types.get(path),'cache-control':'no-store'}})
  }}
}
createServer(async (req,res)=>{
  try {
    const host=req.headers.host
    const allowed=host==='127.0.0.1:'+port||host==='localhost:'+port
    const requestOrigin='http://'+host
    if (!allowed || (req.headers.origin && req.headers.origin !== requestOrigin)) {
      res.writeHead(403).end()
      return
    }
    const buffers=[]
    let size=0
    for await (const part of req) {
      size+=part.length
      if (size>512000) return res.writeHead(413).end()
      buffers.push(part)
    }
    const input = new Request(requestOrigin+req.url,{method:req.method, headers:req.headers,
      body:size?Buffer.concat(buffers):undefined})
    const output = registration&&new URL(input.url).pathname==='/api/registration-sync'?await registration.handle(input):await worker.fetch(input,env)
    res.writeHead(output.status,Object.fromEntries(output.headers))
    res.end(Buffer.from(await output.arrayBuffer()))
  } catch {
    res.writeHead(500).end('Local request failed')
  }
}).listen(port,'127.0.0.1',()=>{
  console.log('Shared auction:',origin,'\nDemo:',origin+'/?demo')
  if (!process.env.AUCTION_KEY) console.log('Auctioneer key for this session:',key)
  if(registration){
    console.log('Registration sync enabled: valid new registrations automatically enter the open pool; no changes after lock.')
    void registration.sync()
    const interval=Number(process.env.HPL_SYNC_INTERVAL_MS||300000)
    setInterval(()=>void registration.sync(),Number.isFinite(interval)&&interval>=60000?interval:300000).unref()
  }
})

