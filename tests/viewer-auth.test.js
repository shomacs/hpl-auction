import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker,{Auction} from '../worker.js'
const origin='https://test.example'
const admin='a'.repeat(48),viewer='v'.repeat(48)
const pool=Array.from({length:36},(_,i)=>({name:'Synthetic '+i,role:'Bowler',base:100000}))
function session(t,secure=true,sockets=[]){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close())
 const security={AUCTION_KEY:admin,...(secure?{VIEWER_KEY:viewer}:{})}
 const sql={exec(query,...args){const rows=db.prepare(query).all(...args);return {toArray:()=>rows}}}
 const room=new Auction({storage:{sql},getWebSockets:()=>sockets},security)
 const env={...security,AUCTION:{idFromName:()=>0,get:()=>room}}
 const call=(path,method='GET',headers={},body=undefined)=>worker.fetch(new Request(origin+path,{method,headers,body}),env)
 return {security,env,call,room}
}
test('private viewer authentication gates HTTP state; viewer key cannot write and tampered sessions fail',async t=>{
 const sockets=[],{call}=session(t,true,sockets)
 assert.equal((await call('/api/state')).status,401)
 assert.equal((await call('/api/access','POST',{Authorization:'Bearer wrong'})).status,401)
 assert.equal((await call('/api/access','POST',{Authorization:'Bearer '+viewer,Origin:'https://untrusted.example'})).status,403)
 const login=await call('/api/access','POST',{Authorization:'Bearer '+viewer})
 assert.ok(login.ok)
 assert.deepEqual(await login.json(),{role:'viewer'})
 const cookie=login.headers.get('set-cookie')
 assert.match(cookie,/HttpOnly/); assert.match(cookie,/Secure/); assert.match(cookie,/SameSite=Strict/)
 assert.doesNotMatch(cookie,new RegExp(viewer))
 const pair=cookie.split(';')[0],token=pair.split('=')[1]
 const state=await (await call('/api/state','GET',{Cookie:pair})).json()
 const setup={kind:'setup',season:'hpl3',names:['A','B','C','D'],budget:10000000,players:pool,version:state.version}
 assert.equal((await call('/api/state','POST',{Authorization:'Bearer '+viewer,Cookie:pair},JSON.stringify(setup))).status,401)
 const approved={sent:[],send(x){this.sent.push(x)},close(){this.closed=true},deserializeAttachment:()=>token}
 const old={sent:[],send(x){this.sent.push(x)},close(){this.closed=true}}
 sockets.push(approved,old)
 assert.equal((await call('/api/state','POST',{Authorization:'Bearer '+admin},JSON.stringify(setup))).status,200)
 assert.ok(old.closed);assert.equal(old.sent.length,0);assert.equal(approved.sent.length,1)
 assert.equal(JSON.parse(approved.sent[0]).season,'hpl3')
 assert.equal((await call('/api/state','GET',{Cookie:pair+'x'})).status,401)
 assert.equal((await call('/api/state')).status,401)
 const privateState=await (await call('/api/state','GET',{Cookie:pair})).json();assert.equal(privateState.pool.length,36)
 const logout=await call('/api/access','DELETE')
 assert.equal(logout.status,204);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/)
})
test('missing viewer secret cannot create or expose HPL3 on cloud; classic rooms stay compatible',async t=>{
 const {call}=session(t,false)
 const state=await (await call('/api/state')).json()
 const setup={kind:'setup',season:'hpl3',names:['A','B','C','D'],budget:10000000,players:pool,version:state.version}
 const denied=await call('/api/state','POST',{Authorization:'Bearer '+admin},JSON.stringify(setup))
 assert.equal(denied.status,409);assert.match(await denied.text(),/viewer key/)
 const secured=session(t,true)
 const login=await secured.call('/api/access','POST',{Authorization:'Bearer '+viewer})
 const cookie=login.headers.get('set-cookie').split(';')[0]
 assert.equal((await secured.call('/api/state','POST',{Authorization:'Bearer '+admin},JSON.stringify(setup))).status,200)
 delete secured.security.VIEWER_KEY; delete secured.env.VIEWER_KEY
 assert.equal((await secured.call('/api/state','GET',{Cookie:cookie})).status,503)
})
test('websocket upgrade is rejected before forwarding unless its viewer session and origin are valid',async t=>{
 globalThis.WebSocketPair=class {}
 t.after(()=>delete globalThis.WebSocketPair)
 let calls=0
 const env={AUCTION_KEY:admin,VIEWER_KEY:viewer,AUCTION:{idFromName:()=>0,get:()=>({fetch:()=>{calls++;return new Response('ok')}})}}
 const request=(headers)=>worker.fetch(new Request(origin+'/api/live',{headers:{Upgrade:'websocket',Origin:origin,...headers}}),env)
 assert.equal((await request({})).status,401)
 assert.equal((await request({Origin:'https://evil.example'})).status,403)
 assert.equal(calls,0)
 const login=await worker.fetch(new Request(origin+'/api/access',{method:'POST',headers:{Authorization:'Bearer '+viewer}}),env)
 const pair=login.headers.get('set-cookie').split(';')[0]
 assert.equal((await request({Cookie:pair})).status,200)
 assert.equal(calls,1)
})


test('optional short viewer access code signs a strong cookie but cannot write or view audit',async t=>{
 const {call,env}=session(t,true)
 const code='Example@2027';env.VIEWER_ACCESS_CODE=code
 const login=await call('/api/access','POST',{Authorization:'Bearer '+code})
 assert.equal(login.status,200);assert.deepEqual(await login.json(),{role:'viewer'})
 const cookie=login.headers.get('set-cookie').split(';')[0];assert.doesNotMatch(cookie,/Example/)
 assert.equal((await call('/api/state','GET',{Cookie:cookie})).status,200)
 assert.equal((await call('/api/state','POST',{Authorization:'Bearer '+code},JSON.stringify({kind:'login'}))).status,401)
 assert.equal((await call('/api/audit','GET',{Authorization:'Bearer '+code})).status,401)
 assert.equal((await call('/api/registration-sync','GET',{Authorization:'Bearer '+code})).status,404)
 assert.equal((await call('/api/access','POST',{Authorization:'Bearer '+admin})).status,200)
 assert.equal((await call('/api/access','POST',{Authorization:'Bearer wrong'})).status,401)
 delete env.VIEWER_KEY
 assert.equal((await call('/api/access','POST',{Authorization:'Bearer '+code})).status,503)
})
