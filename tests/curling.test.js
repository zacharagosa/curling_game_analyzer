import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  align,
  slotTeam,
  recalculate,
  win,
  finalStone,
  boardWP,
  after,
  editedGame,
  csv,
  videoId,
} from '../shared/curling.js'
import { metrics, situation } from '../shared/strategy.js'
import { fixture } from './fixture.js'

test('duplicate scan, missed slot, stick delivery and shift', () => {
  const hits = Array.from({ length: 16 }, (_, i) => ({ at: i * 33, color: slotTeam('Red', i + 1) }))
  hits.splice(4, 1)
  hits.push({ at: 34, stick: true, color: 'Red' })
  const result = align(hits, 'Red')
  assert.deepEqual(
    result.map((x) => x.rock),
    [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
  )
  assert.ok(result[1].stick)
  assert.equal(align(hits.slice(0, 2), 'Red', 1)[0].rock, 2)
  const g = fixture()
  assert.equal(g.ends[0].shots[13].player, 'Red Skip')
  assert.equal(g.ends[0].shots[12].teamRock, 7)
})
test('user hammer and points propagate, blanks retain hammer, null is not a blank', () => {
  const g = fixture(),
    e = g.ends
  e[0].points = -2
  e[0].hammerOverride = 'Yellow'
  recalculate(g)
  assert.equal(e[0].shots[0].team, 'Red')
  assert.equal(e[1].hammer, 'Red')
  assert.deepEqual(e[1].entering, [0, 2])
  assert.equal(e[3].hammer, e[2].hammer)
  e[1].points = null
  recalculate(g)
  assert.equal(e[2].entering, null)
  assert.equal(g.summary.score, null)
  assert.equal(e[3].shots[2].wpa, null)
  assert.equal(metrics(g, {})[0].unknown, true)
})
test('DP has calibrated hammer advantage, symmetry, bounded values and exact last-stone branches', () => {
  assert.ok(Math.abs(win(1, 0, 'Red') - 0.675) < 0.002)
  assert.equal(win(0, 0, 'Red'), 0.67)
  for (let l = 1; l <= 12; l++)
    for (let d = -8; d <= 8; d++) {
      const p = win(l, d, 'Red')
      assert.ok(p >= 0 && p <= 1.0000001)
      assert.ok(Math.abs(p + win(l, -d, 'Yellow') - 1) < 1e-8)
    }
  for (const h of ['Red', 'Yellow'])
    for (let count = 1; count <= 8; count++) {
      const sign = h === 'Red' ? 1 : -1
      const b = { count, lying: h === 'Red' ? 'Yellow' : 'Red', guarded: true }
      const dist = finalStone(h, b)
      assert.ok(dist.every(([k]) => k * sign >= -count))
      assert.ok(Math.abs(dist.reduce((a, [, p]) => a + p, 0) - 1) < 1e-9)
      const exact = boardWP(3, 0, h, 15, b)
      assert.ok((after(3, 0, h, -sign * count) - exact) * sign <= 0)
      assert.ok(Math.abs(exact - dist.reduce((a, [k, p]) => a + p * after(3, 0, h, k), 0)) < 1e-10)
    }
})
test('WPA telescopes through concession', () => {
  const g = fixture()
  assert.ok(Math.abs(g.sanity.residual) < 1e-9)
  g.ends.at(-1).points = null
  g.ends.at(-1).conceded = 'Red'
  recalculate(g)
  assert.equal(g.sanity.final, 0)
  assert.ok(Math.abs(g.sanity.residual) < 1e-9)
})
test('strategy scores process separately, uses prior form only and counts hammer results', () => {
  const g = fixture(),
    s = g.ends[1].shots[0]
  const prior = situation(g, s)
  s.grade = 0
  g.ends[3].shots[15].grade = 0
  assert.deepEqual(situation(g, s), prior)
  const decisions = Object.fromEntries(
    g.ends.flatMap((e) => e.shots.map((s) => [s.seq, { rating: 'Good', certainty: 'High' }])),
  )
  const [r, y] = metrics(g, decisions)
  assert.equal(r.dqi, 100)
  assert.equal(y.dqi, 100)
  assert.equal(r.efficiency.Hammer, 1 / 2)
  assert.equal(y.efficiency.Steal, 1 / 3)
  assert.equal(r.held, 2)
  assert.equal(
    r.matrix.reduce((a, b) => a + b),
    32,
  )
  assert.equal(r.phaseMix.Late.Draw, 12)
})
test('CSV contains escaped local edits without mutating original', () => {
  const g = fixture(),
    edited = editedGame(g, { 50: { grade: 25, called: 'Hit, roll', note: '=SUM(A1)', reviewed: true } })
  assert.match(csv(edited), /"Hit, roll","Draw","Mostly missed","25"/)
  assert.ok(csv(edited).includes("'=SUM"))
  assert.equal(g.ends[0].shots[0].grade, 50)
  assert.equal(videoId('https://youtube.com/live/abcdefghijk?x=1'), 'abcdefghijk')
  assert.throws(() => videoId('https://fake.com/abcdefghijk'))
})
