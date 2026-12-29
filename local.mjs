import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {homedir} from 'node:os'
import worker, {Auction} from './worker.js'

const port = Number(process.env.PORT || 8040)
const origin = 'http://127.0.0.1:' + port
const key = process.env.AUCTION_KEY || randomBytes(24).toString('hex')
const db = new DatabaseSync(process.env.HPL_DB || join(homedir(), '.hpl-local.sqlite'))
const room = new Auction({storage:{sql:{
  exec(query,...args) {
    const rows = db.prepare(query).all(...args)
    return {toArray:()=>rows}
  }
}}})
const types = new Map([['/','text/html'],['/style.css','text/css'],['/app.js','text/javascript'],
  ['/engine.js','text/javascript'],['/cricket.webp','image/webp']])
const env = {
  AUCTION_KEY:key,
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
    if (req.headers.host !== '127.0.0.1:'+port || (req.headers.origin && req.headers.origin !== origin)) {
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
    const input = new Request(origin+req.url,{method:req.method, headers:req.headers,
      body:size?Buffer.concat(buffers):undefined})
    const output = await worker.fetch(input,env)
    res.writeHead(output.status,Object.fromEntries(output.headers))
    res.end(Buffer.from(await output.arrayBuffer()))
  } catch {
    res.writeHead(500).end('Local request failed')
  }
}).listen(port,'127.0.0.1',()=>{
  console.log('Shared auction:',origin,'\nDemo:',origin+'/?demo')
  if (!process.env.AUCTION_KEY) console.log('Auctioneer key for this session:',key)
})
