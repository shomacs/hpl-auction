import assert from 'node:assert/strict'
import test from 'node:test'
import { balance, change, sample } from '../docs/engine.js'

const apply = (state, kind, params = {}) => change(state, { version: state.version, kind, ...params })
const players = count => Array.from({ length: count }, (_, i) => ({
  name: 'Player ' + i, role: 'Bowler', base: 100000
}))
const start = (params = {}) => apply(sample(), 'setup', {
  names: ['East', 'West'], budget: 500000, players: players(4), ...params
})
const bid = (state, team, price) => apply(state, 'bid', { team, price })

test('setup validates the team, budget, roster and base price boundaries', () => {
  for (const names of [[], ['A'], ['A', 'A'], ['A', ' '], ['A', 'x'.repeat(56)],
    Array.from({ length: 17 }, (_, i) => String(i))]) {
    assert.throws(() => start({ names }), /teams|names/)
  }
  for (const budget of [0, -1, 1.5, 10000001, '500000']) {
    assert.throws(() => start({ budget }), /purse/)
  }
  for (const count of [0, 301]) assert.throws(() => start({ players: players(count) }), /players/)
  for (const base of [0, -1, 0.5, 500001, NaN, Infinity]) {
    assert.throws(() => start({ players: [{ ...players(1)[0], base }] }), /base prices/)
  }
  assert.equal(start({ budget: 100000, players: players(1) }).pool.length, 1)
})

test('setup replaces pending and completed results, retaining only permitted player fields', () => {
  const pending = bid(apply(start(), 'unsold'), 1, 130000)
  const player = { ...players(1)[0], contact: 'private', flat: 'private' }
  const fresh = apply(pending, 'setup', { players: [player], names: ['Blue', 'Red'], budget: 150000 })
  assert.equal(fresh.version, pending.version + 1)
  assert.deepEqual(fresh.bids, [])
  assert.deepEqual(fresh.results, [])
  assert.deepEqual(fresh.queue, [0])
  assert.equal(balance(fresh, 1), 150000)
  assert.doesNotMatch(JSON.stringify(fresh), /private/)
  assert.throws(() => apply(fresh, 'unsold', { version: pending.version }), /updated/)
})

test('invalid bids and conflicting actions leave the current lot unchanged', () => {
  const state = bid(apply(start(), 'unsold'), 0, 100000)
  const snapshot = structuredClone(state)
  for (const team of [-1, 0, 2, '1', 0.5, null]) assert.throws(() => bid(state, team, 150000))
  for (const price of [149999, 150000.5, '150000', null, 500001]) assert.throws(() => bid(state, 1, price))
  for (const kind of ['undo', 'recall', 'unsold', 'pick', 'invalid']) {
    assert.throws(() => apply(state, kind, { id: 3 }))
  }
  assert.deepEqual(state, snapshot)
})

test('undo bid restores the previous leader, sale debits only the winner, undo refunds exactly', () => {
  const initial = start()
  const first = bid(initial, 0, 100000)
  const second = bid(first, 1, 150000)
  const reverted = apply(second, 'back')
  assert.deepEqual(reverted.bids, first.bids)
  assert.equal(balance(second, 1), 500000)
  const sold = apply(reverted, 'sold')
  assert.deepEqual(sold.results, [{ id: 0, team: 0, price: 100000 }])
  assert.deepEqual(sold.bids, [])
  assert.deepEqual(sold.names.map((_, i) => balance(sold, i)), [400000, 500000])
  const empty = apply(bid(sold, 0, 400000), 'sold')
  assert.equal(balance(empty, 0), 0)
  assert.throws(() => bid(empty, 0, 100000), /purse/)
  const reopened = apply(apply(empty, 'undo'), 'undo')
  assert.deepEqual(reopened, { ...initial, version: initial.version + 8 })
})

test('manual picks, completion, recall and repeated recall preserve lot order and uniqueness', () => {
  const picked = apply(start(), 'pick', { id: 2 })
  assert.deepEqual(picked.queue, [2, 0, 1, 3])
  const skipped = apply(picked, 'unsold')
  assert.throws(() => apply(skipped, 'pick', { id: 2 }))
  const sold = apply(bid(skipped, 1, 100000), 'sold')
  const done = apply(apply(sold, 'unsold'), 'unsold')
  assert.deepEqual(done.queue, [])
  for (const kind of ['back', 'sold', 'unsold', 'pick', 'bid']) {
    assert.throws(() => apply(done, kind, { id: 0, team: 0, price: 100000 }))
  }
  const again = apply(done, 'recall')
  assert.deepEqual(again.queue, [2, 1, 3])
  assert.deepEqual(again.results, [{ id: 0, team: 1, price: 100000 }])
  assert.throws(() => apply(again, 'recall'))
  assert.deepEqual(apply(apply(again, 'unsold'), 'recall').queue, [1, 3, 2])
})

test('a full 300-player auction across 16 teams reconciles every purse and every result', () => {
  const names = Array.from({ length: 16 }, (_, i) => 'Team ' + i)
  const spent = names.map(() => 0)
  let state = start({ names, players: players(300), budget: 10000000 })
  for (let id = 0; id < 300; id++) {
    const winner = id % names.length
    const price = 150000 + id
    state = bid(state, (winner + 1) % names.length, 100000)
    state = apply(bid(state, winner, price), 'sold')
    spent[winner] += price
    assert.deepEqual(state.results[0], { id, team: winner, price })
    assert.equal(balance(state, winner), state.budget - spent[winner])
  }
  assert.equal(state.queue.length, 0)
  assert.equal(new Set(state.results.map(r => r.id)).size, 300)
  assert.deepEqual(names.map((_, i) => balance(state, i)), spent.map(total => state.budget - total))
})
