import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import fs from 'node:fs'

test('standalone app renders, imports only allowed columns and completes a sale',async()=>{
  const app={},dialog={close(){}}
  const saved=new Map()
  const ctx=vm.createContext({
    console,structuredClone, location:{protocol:'file:'},
    document:{querySelector:q=>q==='#app'?app:dialog,addEventListener(){}},
    window:{addEventListener(){}},localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},
    setTimeout(){},clearTimeout(){}
  })
  const html=fs.readFileSync('HPL-Auction.html','utf8')
  vm.runInContext(html.split('<script type="module">')[1].split('</script>')[0],ctx)
  assert.match(app.innerHTML,/₹1 Cr/)
  const csv=fs.readFileSync(process.env.ROSTER||'example.csv','utf8')
  const players=ctx.readCSV(csv)
  assert.ok(players.length)
  assert.ok(players.every(p=>Object.keys(p).length===8&&!('Age' in p)))
  await ctx.act('setup',{names:['A','B'],budget:10000000,players})
  assert.match(app.innerHTML,/0 \/ /)
  await ctx.act('bid',{team:0,price:500000})
  assert.match(app.innerHTML,/Leading team/)
  await ctx.act('sold')
  assert.match(app.innerHTML,/₹95 L/)
  for(const page of ['players','teams','history','room']){
    vm.runInContext('page="'+page+'";render()',ctx)
    assert.ok(app.innerHTML.includes('Horizon'))
  }
  console.log('Players imported:',players.length)
})
