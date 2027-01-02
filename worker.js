import {change, sample, season3} from './docs/engine.js'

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
 if(!isAuctioneer&&!equal(key,env.VIEWER_KEY))return privateError('Invalid access key',401)
 const expiry=String(Math.floor(Date.now()/1000)+SESSION_SECONDS),token=expiry+'.'+await signature(env.VIEWER_KEY,expiry)
 return Response.json({role:isAuctioneer?'auctioneer':'viewer'},{headers:{'Set-Cookie':sessionCookie(token,url.protocol==='https:'),'Cache-Control':'no-store'}})
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname
    const push = typeof WebSocketPair !== 'undefined'
    if(path==='/api/access')return access(request,env)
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
    const marker = (push ? '<meta name="shared" content="push">' : '<meta name="shared">')+(viewerConfigured(env)?'<meta name="private-access">':'')+(env.LOCAL_ONLY&&env.REGISTRATION_SYNC?'<meta name="registration-sync">':'')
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
  }

  // This channel only distributes snapshots. Writes always use the authenticated HTTP route.
  webSocketMessage(ws) {
    ws.close(1008, 'Read only')
  }

  webSocketClose(ws, code) {
    if (code !== 1006) ws.close(1000)
  }

  async fetch(request) {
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
        state = change(state, action)
      } catch (error) {
        return new Response(error.message, {status: 409})
      }
      snapshot = JSON.stringify(state)
      this.sql.exec('INSERT OR REPLACE INTO room VALUES (1, ?)', snapshot)
      for (const ws of this.ctx.getWebSockets?.() ?? []) {
        // A viewer disconnecting must never turn a committed bid into an HTTP failure.
        try {
          // Re-check socket auth before distributing private data. Pre-auth sockets and sessions
          // expired or invalidated by a rotated viewer key never receive a new HPL #3 snapshot.
          if(protectedMode&&!await tokenAuthorized(ws.deserializeAttachment?.(),this.env)||!protectedMode&&!this.env.LOCAL_ONLY&&season3(state))ws.close(1008,'Viewer sign-in required')
          else ws.send(snapshot)
        } catch { /* socket already closed */ }
      }
    }
    return new Response(snapshot ?? JSON.stringify(state), {
      headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}
    })
  }
}

