import {change, sample, season3} from './docs/engine.js'
import {CloudRegistration,cloudRegistrationConfigured} from './cloud-registration.js'
import {AuditLedger} from './audit-ledger.js'
import {AuditBackup} from './audit-backup.js'
import {AuctionAlarms} from './auction-alarms.js'

const SESSION_SECONDS=12*60*60
const viewerConfigured=env=>typeof env.VIEWER_KEY==='string'&&env.VIEWER_KEY.length>=24&&env.VIEWER_KEY!==env.AUCTION_KEY
const viewerMisconfigured=env=>env.VIEWER_KEY!==undefined&&!viewerConfigured(env)
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function privateError(message,status){return new Response(message,{status,headers:{'Cache-Control':'no-store'}})}
async function signature(secret,expiry){
 const encoder=new TextEncoder(),key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('hpl-viewer:'+expiry)))
 return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
}
function cookieValue(request){return (request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('hpl_viewer='))?.slice('hpl_viewer='.length)||''}
async function tokenAuthorized(token,env){
 if(!viewerConfigured(env)||typeof token!=='string')return false
 const [expiry,sig,...extra]=token.split('.')
 const seconds=Number(expiry),now=Math.floor(Date.now()/1000)
 if(extra.length||!Number.isSafeInteger(seconds)||seconds<=now||seconds>now+SESSION_SECONDS||!sig)return false
 return equal(sig,await signature(env.VIEWER_KEY,expiry))
}
async function viewerAccess(request,env){return tokenAuthorized(cookieValue(request),env)}
function sessionCookie(token,secure,seconds=SESSION_SECONDS){return 'hpl_viewer='+token+'; Path=/; Max-Age='+seconds+'; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')}
async function access(request,env){
 if(!viewerConfigured(env))return privateError('Viewer protection is not configured',503)
 const url=new URL(request.url)
 if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return privateError('Invalid origin',403)
 if(request.method==='DELETE')return new Response(null,{status:204,headers:{'Set-Cookie':sessionCookie('',url.protocol==='https:',0),'Cache-Control':'no-store'}})
 if(request.method!=='POST')return privateError('Method not allowed',405)
 const auth=request.headers.get('Authorization')||'',key=auth.startsWith('Bearer ')?auth.slice(7):''
 const isAuctioneer=env.AUCTION_KEY?.length>=24&&equal(key,env.AUCTION_KEY)
 const viewerCode=env.VIEWER_ACCESS_CODE
 const codeConfigured=typeof viewerCode==='string'&&viewerCode.length>=6&&viewerCode.length<=128&&viewerCode!==env.AUCTION_KEY
 const isViewer=equal(key,env.VIEWER_KEY)||(codeConfigured&&equal(key,viewerCode))
 if(!isAuctioneer&&!isViewer)return privateError('Invalid access key',401)
 const expiry=String(Math.floor(Date.now()/1000)+SESSION_SECONDS),token=expiry+'.'+await signature(env.VIEWER_KEY,expiry)
 return Response.json({role:isAuctioneer?'auctioneer':'viewer'},{headers:{'Set-Cookie':sessionCookie(token,url.protocol==='https:'),'Cache-Control':'no-store'}})
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname
    const push = typeof WebSocketPair !== 'undefined'
    if(path==='/api/access')return access(request,env)
    if(path==='/api/audit'){
      if(request.method!=='GET')return privateError('Method not allowed',405)
      if(!env.AUCTION_KEY||env.AUCTION_KEY.length<24||!equal(request.headers.get('Authorization'),'Bearer '+env.AUCTION_KEY))return privateError('Auctioneer key required',401)
      if(!env.LOCAL_ONLY&&!viewerConfigured(env))return privateError('Viewer protection required',503)
      if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return privateError('Invalid origin',403)
      return env.AUCTION.get(env.AUCTION.idFromName('league')).fetch(request)
    }
    if(path==='/api/registration-sync'){
      if(!cloudRegistrationConfigured(env))return privateError('Registration sync is not configured',404)
      if(!viewerConfigured(env))return privateError('Viewer protection required',503)
      if(!env.AUCTION_KEY||env.AUCTION_KEY.length<24||!equal(request.headers.get('Authorization'),'Bearer '+env.AUCTION_KEY))return privateError('Auctioneer key required',401)
      if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return privateError('Invalid origin',403)
      return env.AUCTION.get(env.AUCTION.idFromName('league')).fetch(request)
    }
    if((path==='/api/state'||path==='/api/live')&&viewerMisconfigured(env))return privateError('Viewer protection is misconfigured; contact the organiser',503)
    if (path === '/api/live') {
      if (!push || request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('WebSocket required', {status: 426})
      }
      if (request.headers.get('Origin') !== url.origin) return new Response('Invalid origin', {status: 403})
      if(viewerConfigured(env)&&!await viewerAccess(request,env))return privateError('Viewer sign-in required',401)
      return env.AUCTION.get(env.AUCTION.idFromName('league')).fetch(request)
    }
    if (path === '/api/state') {
      if (request.method === 'POST') {
        if (!env.AUCTION_KEY || env.AUCTION_KEY.length < 24 ||
            !equal(request.headers.get('Authorization'), 'Bearer ' + env.AUCTION_KEY)) {
          return new Response('Invalid auctioneer key', {status: 401})
        }
      } else if (request.method !== 'GET') {
        return new Response('Method not allowed', {status: 405})
      } else if(viewerConfigured(env)&&!await viewerAccess(request,env))return privateError('Viewer sign-in required',401)
      return env.AUCTION.get(env.AUCTION.idFromName('league')).fetch(request)
    }
    const response = await env.ASSETS.fetch(request)
    if (path !== '/' || !response.ok) return response
    const marker = (push ? '<meta name="shared" content="push">' : '<meta name="shared">')+(viewerConfigured(env)?'<meta name="private-access">':'')+((env.LOCAL_ONLY&&env.REGISTRATION_SYNC||viewerConfigured(env)&&cloudRegistrationConfigured(env))?'<meta name="registration-sync">':'')
    const html = (await response.text()).replace('<title>', marker + '<title>')
    const socketOrigin = (url.protocol === 'https:' ? 'wss://' : 'ws://') + url.host
    return new Response(html, {headers: {
      'Content-Type': 'text/html;charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'self'; connect-src 'self' ${socketOrigin}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`
    }})
  }
}

export class Auction {
  constructor(ctx,env={}) {
    this.ctx = ctx
    this.env = env
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, state TEXT)')
    this.audit=new AuditLedger(this.sql)
    if(!env.LOCAL_ONLY){
      const authorized=()=>viewerConfigured(env)&&typeof env.AUCTION_KEY==='string'&&env.AUCTION_KEY.length>=24
      this.backup=new AuditBackup(this.sql,env,{authorized})
      this.alarms=new AuctionAlarms(ctx.storage,this.backup)
      this.registration=new CloudRegistration(this.alarms.registrationStorage(),env,{
        getState:()=>this.readState(),writeState:(s,before,action)=>{this.audit.record(before,s,action);this.writeState(s)},broadcast:s=>this.broadcast(s),authorized
      })
    }
  }
  readState(){const row=this.sql.exec('SELECT state FROM room WHERE id=1').toArray()[0];return row?JSON.parse(row.state):null}
  writeState(s){this.sql.exec('INSERT OR REPLACE INTO room VALUES (1, ?)',JSON.stringify(s))}
  transaction(fn){
    if(this.ctx.storage.transactionSync)return this.ctx.storage.transactionSync(fn)
    this.sql.exec('BEGIN IMMEDIATE')
    try{const result=fn();this.sql.exec('COMMIT');return result}catch(e){this.sql.exec('ROLLBACK');throw e}
  }
  async broadcast(state){
    const snapshot=JSON.stringify(state),protectedMode=viewerConfigured(this.env)
    for(const ws of this.ctx.getWebSockets?.()??[]){
      try{
        if(protectedMode&&!await tokenAuthorized(ws.deserializeAttachment?.(),this.env)||!protectedMode&&!this.env.LOCAL_ONLY&&season3(state))ws.close(1008,'Viewer sign-in required')
        else ws.send(snapshot)
      }catch{}
    }
  }
  async scheduleBackup(){
    if(!this.backup||!this.alarms)return
    try{
      this.backup.bootstrap()
      if(this.registration?.enabled)await this.registration.ensureAlarm()
      await this.alarms.refresh()
      const due=this.backup.due()
      if(due!==null&&due<=Date.now()+150&&!this.backup.inFlight&&this.ctx.waitUntil){
        this.ctx.waitUntil(this.backup.flush().finally(()=>this.alarms.refresh()).catch(()=>{}))
      }
    }catch{/* Auction result is already durable. Future admin activity/alarm resumes backup. */}
  }
  async alarm(){if(this.alarms)await this.alarms.alarm(this.registration)}


  // This channel only distributes snapshots. Writes always use the authenticated HTTP route.
  webSocketMessage(ws) {
    ws.close(1008, 'Read only')
  }

  webSocketClose(ws, code) {
    if (code !== 1006) ws.close(1000)
  }

  async fetch(request) {
    if(new URL(request.url).pathname==='/api/audit'){
      if(request.method!=='GET'||!this.env.AUCTION_KEY||this.env.AUCTION_KEY.length<24||!equal(request.headers.get('Authorization'),'Bearer '+this.env.AUCTION_KEY))return privateError('Auctioneer key required',401)
      if(!this.env.LOCAL_ONLY&&!viewerConfigured(this.env))return privateError('Viewer protection required',503)
      const q=new URL(request.url).searchParams
      await this.scheduleBackup()
      try{return Response.json({...this.audit.page({before:q.has('before')?Number(q.get('before')):undefined,limit:q.has('limit')?Number(q.get('limit')):undefined,run:q.has('run')?Number(q.get('run')):null,action:q.has('action')?q.get('action'):null}),backup:this.backup?.status()??{status:'disabled'}},{headers:{'Cache-Control':'no-store'}})}
      catch{return privateError('Invalid audit cursor',400)}
    }
    if(new URL(request.url).pathname==='/api/registration-sync'){
      if(!this.registration||!this.registration.enabled)return privateError('Registration sync is not configured securely',503)
      if(!equal(request.headers.get('Authorization'),'Bearer '+this.env.AUCTION_KEY))return privateError('Auctioneer key required',401)
      return this.registration.handle(request)
    }
    let action
    if (request.method === 'POST') {
      try {
        action = await request.json()
      } catch {
        return new Response('Invalid JSON', {status: 400})
      }
    }
    // No await between reading the version and writing the next state.
    const row = this.sql.exec('SELECT state FROM room WHERE id = 1').toArray()[0]
    let state = row ? JSON.parse(row.state) : sample()
    const protectedMode=viewerConfigured(this.env)
    if(!this.env.LOCAL_ONLY&&!protectedMode&&season3(state)&&request.method==='GET')return privateError('HPL #3 viewer protection required',503)
    if(!this.env.LOCAL_ONLY&&!protectedMode&&action?.kind==='setup'&&action.season==='hpl3')return privateError('Configure a separate viewer key before using HPL #3 in a shared room',409)
    if (new URL(request.url).pathname === '/api/live') {
      const [client, server] = Object.values(new WebSocketPair())
      this.ctx.acceptWebSocket(server)
      server.serializeAttachment?.(protectedMode?cookieValue(request):'')
      // Close the gap between the page's first GET and this subscription.
      server.send(row?.state ?? JSON.stringify(sample()))
      return new Response(null, {status: 101, webSocket: client})
    }
    let snapshot = row?.state
    if (action && action.kind !== 'login') {
      try {
        const before=state
        state = change(state, action)
        this.transaction(()=>{this.audit.record(before,state,action);this.writeState(state);try{this.backup?.mark(action.kind)}catch{/* Immutable ledger permits later cursor recovery. */}})
      } catch (error) {
        return new Response(error.message, {status: 409})
      }
      snapshot = JSON.stringify(state)
      await this.broadcast(state)
      if(this.registration&&cloudRegistrationConfigured(this.env)){try{await this.registration.onStateChange(state,action.kind)}catch{/* committed state remains valid; next auctioneer refresh can restart sync */}}
      if(this.backup?.configured)await this.scheduleBackup()
    }
    return new Response(snapshot ?? JSON.stringify(state), {
      headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}
    })
  }
}
