import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { broadcast, paint } from './broadcast.js'
import { Tracker, detector } from '../shared/vision.js'
import {
  checkSequence,
  countHouse,
  evaluate,
  numberFullEnd,
  referenceShot,
  scanEnds,
} from '../shared/overhead.js'
import { draftSchema, validateDraft } from '../shared/scanDraft.js'
import { recalculate } from '../shared/curling.js'

const red = (x, y = 0) => ({ color: 'Red', x, y })
const yellow = (x, y = 0) => ({ color: 'Yellow', x, y })
const shot = {
  end: 1,
  rock: 15,
  color: 'Red',
  direction: 'Away',
  arrival: 10140,
  call: 'Draw to button',
  target: null,
  before: [red(2), red(-9), red(-8, 2), yellow(4)],
  after: [red(2), red(-9), red(-8, 2), yellow(4), red(0.4)],
  checked: true,
  final: false,
}

test('house scoring uses center distance for counters and includes biters', () => {
  assert.equal(countHouse([red(6.3), red(-8)]), 1)
  assert.equal(countHouse([red(-3), yellow(1, 1), yellow(0, 2), yellow(2.6, 2)]), -2)
  assert.equal(countHouse([red(-10), yellow(6.8)]), 0)
  assert.equal(countHouse([]), 0)
  assert.equal(countHouse(null), null)
  assert.equal(countHouse([red(6.45)]), null)
  assert.equal(countHouse([red(1), yellow(1)]), null)
  assert.equal(countHouse([red(1), yellow(3), red(-3.1)]), null)
  assert.equal(countHouse([red(1), yellow(3), red(6.5)]), 1)
})

test('a second counter behind existing guards is a made draw only with a known call', () => {
  assert.equal(countHouse(shot.before), 1)
  assert.equal(countHouse(shot.after), 2)
  assert.equal(evaluate(shot).grade, 100)
  assert.equal(evaluate({ ...shot, call: null }).grade, null)
  assert.equal(evaluate({ ...shot, call: 'Guard', target: { x: -8, y: -1 } }).grade, 0)
  assert.equal(evaluate({ ...shot, call: 'Guard' }).grade, null)
  assert.equal(evaluate({ ...shot, call: 'Draw to target', target: { x: -1, y: 0 } }).grade, 75)
  assert.equal(evaluate({ ...shot, after: [red(1), red(2)] }).grade, null)
  assert.equal(evaluate({ ...shot, after: [...shot.before, red(0.1), red(-1.5)] }).grade, null)
  for (const [x, grade] of [
    [0.5, 100],
    [1.3, 75],
    [2.5, 50],
    [4, 25],
    [5, 0],
  ]) {
    assert.equal(evaluate({ ...shot, before: [], after: [red(x)] }).grade, grade)
  }
})

test('hit grades distinguish the number removed and whether the shooter stayed', () => {
  const hit = (call, after) =>
    evaluate({ ...shot, before: [yellow(1), yellow(2.5)], call, after }).grade
  assert.equal(hit('Takeout', [yellow(2.5)]), 100)
  assert.equal(hit('Double', [yellow(2.5)]), 50)
  assert.equal(hit('Double', []), 100)
  assert.equal(hit('Hit and stay', [red(1)]), 100)
  assert.equal(hit('Hit and stay', []), 50)
  assert.equal(hit('Peel', [red(1)]), 50)
  assert.equal(hit('Peel', []), 100)
  assert.equal(hit('Peel', [yellow(1), yellow(4)]), 0)
  assert.equal(hit('Peel', null), null)
})

test('only confirmed scores carry forward and unchecked grades are excluded', () => {
  const build = (rows) =>
    recalculate({
      ends: scanEnds(rows, 8658),
      config: { video: 'abcdefghijk', quality: 'Overhead', start: 8658, end: 17980, ends: 8 },
    })
  const unknown = build([shot])
  assert.equal(unknown.summary.score, null)
  assert.equal(unknown.summary.graded, 1)
  assert.equal(unknown.ends[0].shots[0].after.count, 2)
  const unchecked = {
    ...shot,
    checked: false,
    arrival: 10340,
    end: 2,
    rock: null,
    direction: 'Home',
  }
  const partial = build([{ ...shot, final: true }, unchecked])
  assert.deepEqual(partial.ends[1].entering, [2, 0])
  assert.equal(partial.ends[1].hammer, 'Yellow')
  assert.equal(partial.ends[1].shots[0].grade, null)
  assert.equal(partial.summary.graded, 1)
  assert.equal(partial.summary.pending, 1)
  assert.equal(partial.summary.winner, null)
  assert.equal(checkSequence([{ ...shot, final: true }, unchecked]), '')
  assert.match(
    checkSequence([
      { ...shot, final: true },
      { ...unchecked, rock: 2 },
    ]),
    /rock numbers/,
  )
  assert.match(checkSequence([{ ...shot, final: true, checked: false }]), /Confirm/)
  assert.match(
    checkSequence([
      { ...shot, final: true },
      { ...shot, arrival: 10195 },
    ]),
    /last shot/,
  )
})

test('slot assignment requires a complete alternating sequence and matches are suggestions only', () => {
  const rows = Array.from({ length: 16 }, (_, i) => ({
    ...shot,
    rock: null,
    color: i % 2 ? 'Yellow' : 'Red',
    arrival: 50 * i + 20,
  }))
  assert.equal(numberFullEnd(rows.slice(1), 1), null)
  assert.equal(numberFullEnd(rows, 1).at(-1).rock, 16)
  rows[4].color = 'Yellow'
  assert.equal(numberFullEnd(rows, 1), null)
  const s = {
    team: 'Red',
    direction: 'Away',
    far: 10140,
    at: 10125,
    end: 1,
    rock: 15,
    called: 'Draw to the button',
    grade: 75,
    reviewed: true,
  }
  const game = { ends: [{ shots: [s] }] }
  const hint = referenceShot(game, shot)
  assert.equal(hint.call, 'Draw to button')
  assert.equal(hint.grade, undefined)
  assert.equal(referenceShot(game, { ...shot, arrival: 10190 }), null)
  game.ends[0].shots.push(s)
  assert.equal(referenceShot(game, shot), null)
})

test('pixel components reject broad house paint, read both colors and mirror the two directions', () => {
  const detect = detector()
  assert.deepEqual(detect(paint([[], []])), [[], []])
  const boards = detect(paint([[red(-9, 1)], [yellow(-8, -1)]]))
  assert.deepEqual(
    boards.map((b) => b.map((s) => s.color)),
    [['Red'], ['Yellow']],
  )
  assert.ok(Math.abs(boards[0][0].x + 9) < 0.06)
  assert.ok(Math.abs(boards[1][0].x + 8) < 0.06)
  assert.equal(detect(Buffer.alloc(1024 * 288 * 4)), null)
})

test('track a guard, ignore outgoing rocks, scrub jumps and cleanup', () => {
  const tracker = new Tracker(),
    rows = []
  const feed = (t, b) => {
    const s = tracker.feed(t, b)
    if (s) rows.push(s)
  }
  for (let i = 0; i <= 60; i++) {
    const x = Math.min(-7, -17 + 1.2 * (i - 10))
    feed(i / 5, [[red(-6 - 0.22 * i)], i < 10 ? [] : [yellow(x)]])
  }
  assert.equal(rows.length, 1)
  assert.equal(rows[0].direction, 'Away')
  assert.deepEqual(rows[0].before, [])
  assert.deepEqual(rows[0].after, [yellow(-7)])
  for (const [t, x] of [
    [50, -12],
    [50.2, -10],
    [58, -8],
    [53, -5],
  ])
    feed(t, [[red(x)], []])
  for (let i = 0; i < 40; i++) feed(60 + i / 5, [[], []])
  assert.equal(rows.length, 1)
})

test('Python + FFmpeg decode a compressed four-camera recording into a reviewable draft', () => {
  const data = mkdtempSync(join(tmpdir(), 'endwise-vision-'))
  try {
    const path = join(data, 'game.mp4')
    broadcast(path)
    const draft = draftSchema.parse(
      JSON.parse(execFileSync('python3', ['tools/overhead.py', path], { encoding: 'utf8' })),
    )
    assert.equal(validateDraft(draft), '')
    assert.equal(draft.rows.length, 1)
    const row = draft.rows[0]
    assert.equal(row.direction, 'Home')
    assert.equal(row.color, 'Red')
    assert.ok(Math.abs(row.arrival - 3) < 0.4)
    assert.equal(countHouse(row.before), -1)
    assert.equal(countHouse(row.after), 1)
    assert.equal(evaluate({ ...row, call: 'Draw to button' }).grade, 100)
    assert.equal(row.call, null)
    assert.equal(row.checked, false)
  } finally {
    rmSync(data, { recursive: true })
  }
})

test('a single same-color departure in the opposite camera anchors the delivery replay', () => {
  const tracker = new Tracker()
  let row
  for (let i = 0; i < 165; i++) {
    const elapsed = i / 5
    const outgoing = elapsed >= 3 && elapsed < 5 ? [red(-8 * (elapsed - 3))] : []
    const incoming = elapsed >= 23 ? [red(Math.min(0, -16 + (elapsed - 23) * 8))] : []
    const result = tracker.feed(100 + elapsed, [outgoing, incoming])
    if (result) row = result
  }
  assert.equal(row.direction, 'Away')
  assert.ok(row.departure >= 103 && row.departure < 105)
  assert.equal(
    scanEnds([{ ...shot, ...row }], 100)[0].shots[0].replayStart,
    Math.floor(row.departure - 3),
  )
})

test('a scan link only accepts an exact video ID and a valid media range', async () => {
  const { scanPreset } = await import('../shared/scanTest.js')
  const preset = (query) => scanPreset(new URLSearchParams(query))
  assert.deepEqual(preset('scan=kagGYGfaphk&from=0&to=1546&sheet=4'), {
    video: 'kagGYGfaphk',
    start: 0,
    end: 1546,
    sheet: 4,
  })
  assert.equal(preset('scan=https://example.org&to=1546'), null)
  assert.equal(preset('scan=kagGYGfaphk&from=1200&to=100'), null)
  assert.equal(preset('scan=kagGYGfaphk&to=86401'), null)
})
test('scan coverage counts distinct sampled seconds even after a seek', async () => {
  const { scanStats } = await import('../shared/scanTest.js')
  const stats = scanStats()
  stats.frame(0.1, false)
  stats.frame(0.7, true)
  stats.frame(11.1, false)
  stats.frame(0.4, true)
  assert.deepEqual(stats.summary(), { frames: 4, sampledSeconds: 2, iceSeconds: 1, detections: [] })
})
