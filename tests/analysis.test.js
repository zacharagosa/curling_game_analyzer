import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cameras, gaps, reconcileTiming, snapshotIds } from '../server/observations.js'
import {
  align,
  cluster,
  finalStone,
  inferHammer,
  recalculate,
  slotTeam,
  spreadBefore,
} from '../shared/curling.js'
import { metrics, hammerChoices, shooterForm, situation, spotlights } from '../shared/strategy.js'
import { fixture } from './fixture.js'

test('cluster chooses corroborated detections and slot recovery prefers a real gap', () => {
  assert.deepEqual(
    cluster([
      { at: 50, edge: 2 },
      { at: 55, far: 62, edge: 4, stick: true },
      { at: 60, far: 67, color: 'Red', edge: 1 },
    ]).map((x) => [x.at, x.stick]),
    [[60, true]],
  )
  const rows = Array.from({ length: 16 }, (_, i) => ({
    at: i * 40 + 15,
    far: i * 40 + 24,
    color: slotTeam('Yellow', i + 1),
  }))
  assert.equal(inferHammer(rows), 'Yellow')
  rows.splice(5, 1)
  assert.equal(inferHammer(rows), null)
  const first = gaps({ start: 0, end: 655, hammer: 'Yellow' }, rows)[0]
  assert.equal(first.priority, 0)
  assert.ok(first.start < 215 && first.end > 224)
  assert.deepEqual(
    align(rows, 'Yellow').map((x) => x.rock),
    Array.from({ length: 16 }, (_, i) => i + 1).filter((k) => k !== 6),
  )
  assert.match(cameras('Home'), /BL target/)
  assert.match(cameras('Away'), /BR target/)
})

test('split estimates preserve raw data and distinguish contact from an impossible free run', () => {
  const passes = [
    { back: 3.4, hog: 9 },
    { back: 3.5, hog: 9.2 },
    { back: 11, hog: 33 },
  ]
  const contact = reconcileTiming(passes, { contact: 'hit_removed', resting: 'guard' })
  assert.equal(contact.back, 3.5)
  assert.equal(contact.hog, 9.1)
  assert.equal(contact.timingFlag, true)
  assert.equal(reconcileTiming(passes, { contact: 'none', resting: 'guard' }).hog, null)
  assert.equal(passes[2].hog, 33)
  assert.equal(reconcileTiming([{ hog: 16 }], { resting: 'through_back', contact: 'none' }).hog, null)
  assert.equal(reconcileTiming([{ hog: 16 }], { resting: 'guard', contact: 'none' }).hog, 16)
})

test('no score never means tied, without losing hammer-change observations', () => {
  const g = fixture()
  for (const e of g.ends) e.points = null
  recalculate(g)
  for (const e of g.ends) {
    assert.equal(e.entering, null)
    assert.equal(e.outcomes, null)
    assert.equal(e.startWP, null)
    assert.ok(e.shots.every((s) => s.leverage == null && s.wpa == null))
    assert.equal(hammerChoices(e), null)
  }
  const [r, y] = metrics(g, {})
  assert.equal(r.flips, 1)
  assert.equal(r.retained, 1)
  assert.equal(y.flips, 1)
  assert.equal(r.efficiency.Hammer, null)
  assert.deepEqual(r.scoreMix, {})
  assert.equal(situation(g, g.ends[0].shots[1]).tacticalOptions.plan, null)
})
test('profile priors, phase weights, certainty exclusions and ranked snapshot coverage', () => {
  const g = fixture()
  const [a, , b] = g.ends[0].shots
  a.called = b.called = 'Takeout'
  a.grade = 100
  const profile = shooterForm([a, b], b)
  assert.equal(profile.form.Hit.attempts, 1)
  assert.equal(profile.form.Hit.shrunk, (1 + 4 * 0.48) / 5)
  assert.equal(profile.form.Draw.shrunk, 0.55)
  assert.equal(profile.rates.double, 0.27)
  const end = g.ends[3],
    last = end.shots[14]
  const calls = {
    [a.seq]: { rating: 'Good', certainty: 'Low' },
    [last.seq]: { rating: 'Poor', certainty: 'High' },
  }
  for (const e of g.ends) e.points = null
  recalculate(g)
  const c = metrics(g, calls)[1]
  assert.equal(c.dqi, Math.round((100 * (0.7 * 0.25)) / (0.7 * 0.25 + 1.9)))
  assert.deepEqual(c.matrix, [0, 0, 1, 0])
  assert.deepEqual(
    spotlights(g, calls).map((x) => x.shot.seq),
    [last.seq],
  )
  g.config.quality = 'Standard'
  const targets = snapshotIds(g)
  assert.equal(targets.size, 4)
  assert.ok(targets.has(64))
  assert.ok(g.ends.every((e) => e.shots.filter((s) => targets.has(s.seq)).length <= 2))
})
test('last-rock scoring reacts to cover, counts and location without creating a second counter', () => {
  const open = { lying: 'Red', ring: '12ft', count: 1, guarded: false }
  const chance = (b) =>
    finalStone('Yellow', b)
      .filter(([k]) => k < 0)
      .reduce((p, [, v]) => p + v, 0)
  assert.ok(chance(open) > chance({ ...open, ring: '4ft' }))
  assert.ok(chance(open) > chance({ ...open, count: 2 }))
  assert.ok(chance(open) > chance({ ...open, guarded: true }))
  assert.ok(!finalStone('Yellow', open).some(([k]) => k === -2))
  assert.ok(finalStone('Yellow', { ...open, yellowStones: 1 }).some(([k]) => k === -2))
  assert.ok(spreadBefore(1, 0, 'Yellow', 16, open) > 0)
  const g = fixture()
  const e = g.ends[1],
    choices = hammerChoices(e)
  assert.ok(Math.abs(choices['Blank vs one'] - (e.outcomes[-1] - e.outcomes[0])) < 1e-9)
})

test('missing verification flags do not invalidate the ranking of imported spotlights', () => {
  const g = fixture()
  const d = Object.fromEntries(
    g.ends.flatMap((e) => e.shots).map((s) => [s.seq, { rating: 'Good', certainty: 'High' }]),
  )
  d[9].rating = 'Poor'
  const picks = spotlights(g, d)
  assert.ok(picks.every((x) => Number.isFinite(x.rank)))
  assert.equal(picks[0].shot.seq, 9)
})

test('intent separates a guarded counter and button cue from guard weight, without seeing the finish', async () => {
  const { callContext } = await import('../server/intent.js')
  const e = { number: 1, entering: [0, 0], hammer: 'Yellow', points: -3, note: 'hidden result' }
  const s = { rock: 15, color: 'Red', actual: 'hidden result', grade: 25 }
  const before = {
    lying: 'Red',
    count: 1,
    ring: '4ft',
    guarded: true,
    redGuards: 2,
    yellowStones: 2,
    summary: 'hidden result',
  }
  const context = callContext({ ends: 8 }, e, s, before)
  assert.match(context, /"thrower":"Red"/)
  assert.match(context, /"redGuards":2/)
  assert.match(context, /"ownStonesAfterThis":0,"opponentStonesAfterThis":1/)
  assert.match(context, /draw to add a point/)
  assert.doesNotMatch(context, /hidden result|25/)
  const changed = callContext({ ends: 8 }, { ...e, points: 1 }, { ...s, grade: 0 }, before)
  assert.equal(context, changed)
  assert.match(callContext({ ends: 8 }, e, { rock: 16 }, before), /no reply to guard/)
  assert.doesNotMatch(callContext({ ends: 8 }, e, s, null), /Shot rock is guarded/)
})
