import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { room } from './room.js'

const { chromium } = createRequire(import.meta.url)('playwright')

const act = (p, name) => {
  const scope = ['history', 'room', 'teams', 'players'].includes(name) ? 'nav ' : ''
  return p.locator(scope + '[data-act="' + name + '"]:visible').click()
}
const text = (p, selector) => p.locator(selector).innerText()
const show = (p, selector) => p.locator(selector).waitFor({ state: 'visible' })
const confirm = async (p, kind) => {
  await act(p, kind)
  await act(p, 'confirm-' + kind)
}
async function session(t) {
  const server = await room(t)
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const context = await browser.newContext({ acceptDownloads: true })
  const errors = []
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [], 'uncaught browser errors')
  })
  async function page(path = '/?demo') {
    const p = await context.newPage()
    p.on('pageerror', error => errors.push(error.message))
    p.setDefaultTimeout(3500)
    await p.goto(new URL(path, server.url).href)
    await show(p, '.hero')
    return p
  }
  return { ...server, page }
}
async function setup(p, csv, teams = 'East\nWest') {
  await act(p, 'account')
  await act(p, 'setup')
  await p.fill('[name=teams]', teams)
  await p.fill('[name=budget]', '500000')
  if (csv !== undefined) await p.setInputFiles('[name=file]', {
    name: 'roster.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)
  })
  await p.check('[type=checkbox]')
  await p.click('#setup button')
}
async function bid(p, team, price) {
  if (price !== undefined) await p.fill('[name=price]', String(price))
  await p.click('[data-act="bid-' + team + '"]')
}
async function login(p, key) {
  await act(p, 'account')
  await p.fill('[name=key]', key)
  await p.click('#login button')
  await show(p, '#bid')
}
async function exportResults(p) {
  const pending = p.waitForEvent('download')
  await act(p, 'export')
  const file = await pending
  assert.equal(file.suggestedFilename(), 'HPL-results.csv')
  return readFile(await file.path(), 'utf8')
}

test('practice auction from CSV through complete, export, recall and undo', async t => {
  const { page, get } = await session(t)
  const initial = await get()
  const p = await page()
  const follower = await page()
  await setup(p, await readFile('example.csv'))
  await show(follower, 'text=0 / 3 players')
  await act(p, 'players')
  await p.fill('[type=search]', 'ViKrAm')
  assert.equal(await p.locator('.player:visible').count(), 1)
  await p.selectOption('#filter', 'Batsman')
  assert.equal(await p.locator('.player:visible').count(), 0)
  await p.selectOption('#filter', 'Bowler')
  await act(p, 'pick-1')
  assert.equal(await text(p, '.hero h1'), 'Vikram Singh')
  await act(p, 'plus')
  assert.equal(await p.inputValue('[name=price]'), '200000')
  await act(p, 'minus')
  await act(p, 'minus')
  assert.equal(await p.inputValue('[name=price]'), '150000')
  await bid(p, 0, 149999)
  assert.ok(await p.isDisabled('[data-act=sold]'))
  await bid(p, 0, 150000)
  assert.ok(await p.isDisabled('[data-act=shuffle]'))
  assert.ok(await p.isDisabled('[data-act=unsold]'))
  assert.equal(await p.locator('[data-act="bid-0"]:disabled').count(), 1)
  assert.equal(await p.inputValue('[name=price]'), '200000')
  await bid(p, 1, 500001)
  assert.match(await text(p, '#toast'), /Insufficient purse/)
  await bid(p, 1, 200000)
  assert.match(await text(p, '.score'), /West/)
  await act(p, 'back')
  assert.match(await text(p, '.score'), /East/)
  await act(p, 'sold')
  await act(p, 'close')
  assert.equal(await text(p, '.hero h1'), 'Vikram Singh')
  await confirm(p, 'sold')
  await act(p, 'teams')
  assert.match(await text(p, '.squads'), /Purse left\s+₹3.5 L/)
  await act(p, 'room')
  await confirm(p, 'unsold')
  await bid(p, 1, 500000)
  await confirm(p, 'sold')
  assert.equal(await text(p, '.hero h1'), 'Auction complete')
  assert.equal(await p.locator('#bid').count(), 0)
  const report = await exportResults(p)
  assert.deepEqual(report.split('\r\n'), [
    '"ID","Name","Skill","Base","Status","Team","Price"',
    '"1","Rohan Sharma","All Rounder","200000","Unsold","","0"',
    '"2","Vikram Singh","Bowler","150000","Sold","East","150000"',
    '"3","Aditya Jain","Batsman","100000","Sold","West","500000"'
  ])
  await p.reload()
  await show(p, 'text=Auction complete')
  await confirm(p, 'recall')
  assert.equal(await text(p, '.hero h1'), 'Rohan Sharma')
  await act(p, 'history')
  await confirm(p, 'undo')
  await act(p, 'room')
  assert.equal(await text(p, '.hero h1'), 'Aditya Jain')
  await show(follower, 'text=1 / 3 players')
  assert.deepEqual(await get(), initial)
})

test('viewer access, sign in, public display, live refresh, sign out and reload', async t => {
  const { page, key, get } = await session(t)
  const p = await page('/')
  const viewer = await page('/')
  assert.equal(await p.locator('#bid').count(), 0)
  await act(p, 'account')
  await p.fill('[name=key]', 'incorrect')
  await p.click('#login button')
  await show(p, 'text=Invalid auctioneer key')
  await act(p, 'close')
  await login(p, key)
  await act(p, 'project')
  assert.equal(await p.locator('#bid,nav').count(), 0)
  await act(p, 'project')
  await bid(p, 1, 500000)
  await show(p, '.score :text("Leading team")')
  assert.deepEqual((await get()).bids, [{ team: 1, price: 500000 }])
  await viewer.locator('.score').filter({ hasText: 'Horizon Smashers' }).waitFor({ timeout: 15000 })
  assert.equal(await viewer.locator('#bid').count(), 0)
  await act(p, 'account')
  await act(p, 'logout')
  assert.equal(await p.locator('#bid').count(), 0)
  await login(p, key)
  await p.reload()
  await show(p, '.hero')
  assert.equal(await p.locator('#bid').count(), 0)
})

test('standalone file works without a server, shuffles, saves and reloads', async t => {
  const { page, stop } = await session(t)
  await stop()
  const p = await page(new URL('../HPL-Auction.html', import.meta.url))
  const name = await text(p, '.hero h1')
  await act(p, 'shuffle')
  const next = await text(p, '.hero h1')
  assert.notEqual(name, next)
  await bid(p, 0, 500000)
  await p.reload()
  assert.equal(await text(p, '.hero h1'), next)
  assert.match(await text(p, '.score'), /Horizon Warriors/)
  await confirm(p, 'sold')
  assert.match(await text(p, 'section'), /13 \/ 50 players/)
})

test('original skill scoring, quoted UTF-8 CSV, private columns and export escaping', async t => {
  const { page, key, get } = await session(t)
  const p = await page('/')
  await login(p, key)
  const csv = '\uFEFFName,Preferred Playing Position,Skill,Batting Skill Level,Bowler Skill Level,Bowler Type,Wicket Keeper,Phone,Flat\r\n' +
    '"Asha, ""Ace""",Middle Order,All Rounder,Advanced,Advanced,Medium,No,PRIVATE,PRIVATE\r\n' +
    '=Demo,Middle Order,Batsman,Advanced,NA,None,No,PRIVATE,PRIVATE\r\n'
  await setup(p, csv, 'उत्तर\nSouth')
  await show(p, 'text=0 / 2 players')
  const data = await get()
  assert.equal(data.names[0], 'उत्तर')
  assert.deepEqual(data.pool.map(({ name, base }) => [name, base]), [['Asha, "Ace"', 200000], ['=Demo', 100000]])
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE/)
  await act(p, 'history')
  const report = await exportResults(p)
  assert.match(report, /"Asha, ""Ace"""/)
  assert.ok(report.includes('"' + "'=Demo" + '"'))
  assert.doesNotMatch(report, /PRIVATE/)
})

test('malformed imports cannot replace the current auction', async t => {
  const { page } = await session(t)
  const p = await page()
  for (const bad of ['Name,Skill,Base\n', 'Name,Skill,Base\n"Player,Bowler,100000', 'Name,Skill,Base\nP,Bowler', 'Name,Base\nP,100000', 'x'.repeat(500000)]) {
    await setup(p, bad)
    await show(p, '#setup [role=alert]:not(:empty)')
    assert.match(await text(p, '#setup [role=alert]'), /Invalid CSV|Check CSV row|CSV too large/)
    await act(p, 'close')
    assert.match(await text(p, 'section'), /12 \/ 50 players/)
  }
  for (const bad of ['0','500001']) {
    await setup(p, 'Name,Skill,Base\nA,Bowler,' + bad)
    await show(p, 'text=Check base prices')
    assert.match(await text(p, 'section'), /12 \/ 50 players/)
  }
})

test('room, player list, history and squads fit common phone, tablet and desktop widths', async t => {
  const { page } = await session(t)
  const p = await page()
  await bid(p, 0, 500000)
  const issues = []
  for (const width of [320, 360, 390, 430, 768, 841, 1024, 1280, 1440]) {
    await p.setViewportSize({ width, height: 800 })
    for (const view of ['room','players','history','teams']) {
      await act(p, view)
      const actual = await p.evaluate(() => document.documentElement.scrollWidth)
      if (actual > width + 1) issues.push({ width, view, actual })
    }
  }
  assert.deepEqual(issues, [])
})

test('two signed-in tabs cannot overwrite a newer pending bid', async t => {
  const { page, key, get } = await session(t)
  const a = await page('/')
  const b = await page('/')
  await login(a, key)
  await login(b, key)
  await bid(a, 1, 350000)
  await show(a, '.score :text("Leading team")')
  await bid(b, 2, 400000)
  await show(b, 'text=Auction updated. Review before trying again.')
  assert.deepEqual((await get()).bids, [{ team: 1, price: 350000 }])
})

test('offline badge, failed bid and recovery after reconnecting to the same database', async t => {
  const { page, stop, start, get, key } = await session(t)
  const p = await page('/')
  await login(p, key)
  const initial = await get()
  await stop()
  await p.locator('.badge').filter({ hasText: 'Offline' }).waitFor({ timeout: 15000 })
  await bid(p, 1, 350000)
  await show(p, '#toast:not(:empty)')
  assert.doesNotMatch(await text(p, '.score'), /Leading team/)
  await start()
  await p.locator('.badge').filter({ hasText: 'Live' }).waitFor({ timeout: 15000 })
  assert.deepEqual(await get(), initial)
  await bid(p, 1, 350000)
  await show(p, '.score :text("Leading team")')
  assert.deepEqual((await get()).bids, [{ team: 1, price: 350000 }])
})

test('omitting the optional roster deliberately reuses the pool after confirmation', async t => {
  const { page, get, key } = await session(t)
  const p = await page('/')
  await login(p, key)
  const before = await get()
  await setup(p)
  await show(p, 'text=0 / 50 players')
  const after = await get()
  assert.deepEqual(after.pool, before.pool)
  assert.deepEqual(after.results, [])
  assert.equal(after.version, before.version + 1)
})

for (const [problem, csv, message] of [
  ['an empty file', '', /selected CSV file is empty/],
  ['duplicate prices', 'Name,Skill,Base,Base\nPlayer,Bowler,1,200000', /Duplicate CSV column Base/],
  ['duplicate names', 'Name,Name,Skill,Base\nA,B,Bowler,200000', /Duplicate CSV column Name/],
  ...['0x100', '2e5', '100.5', '-1', 'abc', '+100'].map(price =>
    ['a price of ' + price, 'Name,Skill,Base\nPlayer,Bowler,' + price, /whole rupees.*row 2/])
]) {
  test('preserve the active auction when importing ' + problem, async t => {
    const { page, get, key } = await session(t)
    const p = await page('/')
    await login(p, key)
    const before = await get()
    await setup(p, csv)
    await show(p, '#setup [role=alert]:not(:empty)')
    assert.match(await text(p, '#setup [role=alert]'), message)
    assert.deepEqual(await get(), before)
  })
}

test('player search and role filter survive a live update', async t => {
  const { page, get, post } = await session(t)
  const p = await page('/')
  await act(p, 'players')
  await p.fill('[type=search]', 'Vikram')
  await p.selectOption('#filter', 'Bowler')
  await p.focus('[type=search]')
  await p.press('[type=search]', 'ArrowLeft')
  assert.equal(await p.locator('.player:visible').count(), 1)
  const before = await get()
  const res = await post({ kind: 'unsold', version: before.version })
  assert.equal(res.status, 200)
  await p.locator('.player[data-id="' + before.queue[0] + '"] .tail')
    .filter({ hasText: 'Unsold' }).waitFor({ state: 'attached', timeout: 15000 })
  assert.deepEqual([await p.inputValue('[type=search]'), await p.inputValue('#filter')], ['Vikram', 'Bowler'])
  assert.equal(await p.locator('.player:visible').count(), 1)
  assert.match(await text(p, '.player:visible'), /Vikram Singh/)
  assert.equal(await p.locator('[type=search]:focus').evaluate(el => el.selectionStart), 5)
})

// HPL #3 uses a synthetic export shaped like the captain roster sheet.
test('HPL #3 imports 40 rows, excludes 4 captains, enforces tiered bidding in the live room', async t => {
  const { page, key, get, post } = await session(t)
  const p = await page('/')
  await login(p, key)
  await act(p, 'account'); await act(p, 'setup')
  await p.selectOption('[name=season]', 'hpl3')
  await p.fill('[name=teams]', 'Captain A\\nCaptain B\\nCaptain C\\nCaptain D'.replaceAll('\\n','\n'))
  await p.fill('[name=budget]', '10000000')
  const csv = ['Player,Auction status,Primary role,23 Jan,24 Jan,30 Jan,31 Jan',
    ...Array.from({length:40},(_,i)=>'Synthetic '+i+','+(i<4?'Captain':'Auction pool')+',All-rounder,Yes,No,Yes,Yes')].join('\n')
  await p.setInputFiles('[name=file]',{name:'roster.csv',mimeType:'text/csv',buffer:Buffer.from(csv)})
  await p.check('[type=checkbox]'); await p.click('#setup button')
  await show(p,'text=0 / 36 players'); await show(p,'[aria-label="Availability: 23 Jan, 30 Jan, 31 Jan"]')
  const initial=await get()
  assert.equal(initial.pool.length,36); assert.equal(initial.pool[0].name,'Synthetic 4')
  assert.ok(initial.pool.every(x=>x.base===100000))
  assert.equal(await p.inputValue('[name=price]'),'100000')
  assert.ok(await p.locator('[name=price]').getAttribute('readonly')!==null)
  assert.ok(await p.locator('[data-act="bid-0"]').innerText().then(s=>s.includes('max ₹90 L')))
  for(let i=1;i<=10;i++){
    await bid(p,i%2)
    await p.waitForFunction(expected=>document.querySelector('[name=price]')?.value===String(expected),i<10?(i+1)*100000:1200000)
  }
  let s=await get(); assert.equal(s.bids.at(-1).price,1000000)
  const invalid=await post({kind:'bid',version:s.version,team:2,price:1300000})
  assert.equal(invalid.status,409); assert.match(await invalid.text(),/exact next bid/)
  assert.equal((await get()).version,s.version)
  await bid(p,2); await p.waitForFunction(()=>document.querySelector('[name=price]')?.value==='1400000')
  await confirm(p,'sold'); await show(p,'text=1 / 36 players')
  assert.match((await p.locator('.team').allTextContents()).join(' '),/8 open/)
  s=await get(); assert.equal(s.results[0].price,1200000); assert.equal(s.results[0].team,2)
})

