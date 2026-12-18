import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.js'
import { recalculate, shotType } from '../shared/curling.js'
import { endPlan, priorForm, scenarios, shotPlan, teamReport } from '../shared/coaching.js'
import { situation } from '../shared/strategy.js'

test('last end counts, ties, hammer after a steal and extra-end assumptions', () => {
  const g = fixture()
  const e = { number: 4, entering: [6, 2], hammer: 'Yellow' }
  assert.equal(endPlan(g, e, 'Yellow').title, 'Score 4 to tie, 5 to win')
  const options = scenarios(g, e, 'Yellow')
  assert.equal(options.find((o) => o.points === 2).win, 0)
  assert.equal(options.find((o) => o.points === 4).next, 'Red')
  assert.equal(options.find((o) => o.points === 5).win, 1)
  assert.equal(options.find((o) => o.points === 5).next, null)
  assert.equal(scenarios(g, e, 'Red').find((o) => o.points === -4).win, 0.67)
  e.hammer = 'Red'
  assert.match(endPlan(g, e, 'Yellow').title, /Steal 4/)
  e.entering = [3, 3]
  assert.equal(endPlan(g, e, 'Yellow').aim, 'steal')
  assert.equal(endPlan(g, e, 'Red').aim, 'single')
  e.entering = [2, 3]
  assert.match(endPlan(g, e, 'Red').title, /1 to tie, 2 to win/)
  assert.equal(endPlan(g, e, 'Yellow').aim, 'clean')
  e.entering = [0, 8]
  assert.equal(endPlan(g, e, 'Red').title, 'Score 8 to tie')
})

test('blank vs one uses the team perspective and never changes the end', () => {
  const g = fixture()
  const e = Object.freeze({ number: 3, entering: [3, 3], hammer: 'Yellow' })
  assert.equal(endPlan(g, e, 'Yellow').aim, 'blank')
  const y = scenarios(g, e, 'Yellow')
  const r = scenarios(g, e, 'Red')
  assert.equal(y.find((o) => o.points === 0).next, 'Yellow')
  assert.equal(y.find((o) => o.points === 1).next, 'Red')
  assert.equal(y.find((o) => o.points === -1).next, 'Yellow')
  for (const x of y) assert.ok(Math.abs(x.win + r.find((a) => a.points === -x.points).win - 1) < 1e-9)
  assert.deepEqual(scenarios(g, { ...e, hammer: null }, 'Red'), [])
  assert.equal(endPlan(g, { ...e, entering: null }, 'Red'), null)
  assert.equal(endPlan(g, { ...e, entering: [5, 3] }, 'Yellow').aim, 'build')
  assert.equal(endPlan(g, { ...e, entering: [5, 3] }, 'Red').aim, 'force')
})

test('five-rock protection and conditional targets use only information from before the throw', () => {
  const g = fixture(),
    e = g.ends[1],
    s = e.shots[1]
  e.shots[0].called = 'Center guard'
  s.called = 'Takeout'
  const initial = situation(g, s)
  assert.match(initial.tacticalOptions.option, /If their center guard/)
  assert.ok(!('ev' in initial))
  Object.assign(s, { grade: 0, actual: 'hit & stay', after: { lying: 'Yellow', count: 1 }, wpa: -0.2 })
  e.shots[2].called = 'Runback'
  e.points = 4
  assert.deepEqual(situation(g, s), initial)
  assert.equal(shotPlan(g, e, e.shots[4]).protected, true)
  assert.equal(shotPlan(g, e, e.shots[5]).protected, false)
  assert.equal(shotPlan(g, e, { ...s, provisional: true }), null)
  const middle = e.shots[7]
  middle.before = { lying: 'Red', count: 2, doubleRisk: true }
  assert.match(shotPlan(g, e, middle).option, /double/)
  middle.before = { lying: 'Yellow', count: 2, doubleRisk: true }
  assert.match(shotPlan(g, e, middle).option, /split/)
})

test('same-player form and opening patterns distinguish draws from guard calls', () => {
  assert.equal(shotType({ called: 'Draw behind guard' }), 'Draw')
  assert.equal(shotType({ called: 'Come around guard' }), 'Draw')
  assert.equal(shotType({ called: 'Corner guard' }), 'Guard')
  assert.equal(shotType({ called: 'Peel guard' }), 'Hit')
  const g = fixture()
  g.ends[1].points = 1
  g.ends[2].points = -2
  g.ends[3].points = null
  recalculate(g)
  const [a, b] = g.ends.slice(1, 3)
  for (const e of [a, b]) for (const k of [1, 3]) e.shots[k].called = 'Draw behind guard'
  a.shots[1].grade = 100
  a.shots[3].grade = 0
  const calls = { [a.shots[1].seq]: { rating: 'Questionable' }, [a.shots[3].seq]: { rating: 'Good' } }
  assert.deepEqual(priorForm(g, b.shots[1]), { family: 'Draw', attempts: 2, average: 50 })
  const r = teamReport(g, 'Yellow', calls)
  assert.equal(r.openers, 4)
  assert.equal(r.corners, 0)
  assert.deepEqual(
    r.stats.map((x) => x[1]),
    ['1 / 2', '1 / 2', '0 / 1', '1 / 1'],
  )
  assert.match(r.topics[0].change, /scored 2 in end 3/)
  assert.deepEqual(
    r.topics[0].clips.map((c) => c.label),
    ['Risky call made', 'Scored 2+', 'Good call missed'],
  )
  b.shots[3].called = 'Corner guard'
  assert.equal(teamReport(g, 'Yellow').corners, 1)
  b.shots[3].called = 'Unknown'
  assert.equal(teamReport(g, 'Yellow').openers, 2)
  a.shots[1].provisional = true
  assert.equal(teamReport(g, 'Yellow').openers, 0)
})
