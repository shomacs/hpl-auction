import {change, sample} from './docs/engine.js'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname
    const push = typeof WebSocketPair !== 'undefined'
    if (path === '/api/live') {
      if (!push || request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('WebSocket required', {status: 426})
      }
      if (request.headers.get('Origin') !== url.origin) return new Response('Invalid origin', {status: 403})
      return env.AUCTION.get(env.AUCTION.idFromName('league')).fetch(request)
    }
    if (path === '/api/state') {
      if (request.method === 'POST') {
        if (!env.AUCTION_KEY || env.AUCTION_KEY.length < 24 ||
            request.headers.get('Authorization') !== 'Bearer ' + env.AUCTION_KEY) {
          return new Response('Invalid auctioneer key', {status: 401})
        }
      } else if (request.method !== 'GET') {
        return new Response('Method not allowed', {status: 405})
      }
      return env.AUCTION.get(env.AUCTION.idFromName('league')).fetch(request)
    }
    const response = await env.ASSETS.fetch(request)
    if (path !== '/' || !response.ok) return response
    const marker = push ? '<meta name="shared" content="push">' : '<meta name="shared">'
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
  constructor(ctx) {
    this.ctx = ctx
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
    if (new URL(request.url).pathname === '/api/live') {
      const [client, server] = Object.values(new WebSocketPair())
      this.ctx.acceptWebSocket(server)
      // Close the gap between the page's first GET and this subscription.
      server.send(row?.state ?? JSON.stringify(sample()))
      return new Response(null, {status: 101, webSocket: client})
    }
    let state = row ? JSON.parse(row.state) : sample()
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
        try { ws.send(snapshot) } catch { /* socket already closed */ }
      }
    }
    return new Response(snapshot ?? JSON.stringify(state), {
      headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}
    })
  }
}
