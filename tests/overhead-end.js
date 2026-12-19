// Standalone pixel benchmark. These scripted shots do not represent a club game.
// Each row gives finish x/y in feet, call, expected grade and signed house count,
// removed shot numbers and optional intended target. A null x means a roll-out.
import assert from 'node:assert/strict'
import { paint } from './broadcast.js'
import { detector, Tracker } from '../shared/vision.js'
import { countHouse, evaluate } from '../shared/overhead.js'

const shots = [
  [-8, -2, 'Guard', 100, 0, [], -8, -2],
  [-9, 3, 'Guard', 75, 0, [], -9, 1.5],
  [-1.5, 0, 'Draw to button', 75, 1, []],
  [-1.5, 0, 'Hit and stay', 100, -1, [3]],
  [-1.5, 0, 'Hit and stay', 100, 1, [4]],
  [-2, 1.6, 'Draw to target', 100, 1, [], -2, 2],
  [null, 1.6, 'Peel', 100, 1, [6]],
  [-2.5, -1, 'Draw to button', 50, 1, []],
  [null, -1, 'Takeout', 100, 1, [8]],
  [null, 0, 'Takeout', 100, 0, [5]],
  [-3, -3, 'Draw to button', 0, 1, []],
  [-1, 2.2, 'Draw to button', 50, -1, []],
  [-1, 2.2, 'Hit and stay', 100, 2, [12]],
  [null, 2.2, 'Hit and stay', 50, 1, [13]],
  [-0.4, 0.1, 'Draw to button', 100, 2, []],
  [1.4, 0, 'Draw to button', 75, 1, []],
]
const read = detector()
for (const obstructed of [false, true]) {
  const tracker = new Tracker()
  const missed = []
  let board = [],
    count = 0,
    final
  for (const [i, [x, y, call, grade, points, removed, tx, ty]] of shots.entries()) {
    const color = i % 2 ? 'Yellow' : 'Red'
    const after = board.filter((b) => !removed.includes(b.id))
    if (x !== null) after.push({ color, x, y, id: i + 1 })
    const start = 30 + i * 80
    // Sample a clip at 5 fps. In the second run the entering stone is hidden
    // for 1.6 seconds on four throws. The final position is still visible.
    const beforeFrame = paint([board, []]),
      afterFrame = paint([after, []])
    const detections = []
    for (let k = 0; k < 51; k++) {
      const pos = -17 + 1.6 * (k - 10)
      const hide = obstructed && i % 4 === 1 && k >= 11 && k <= 18
      const frame =
        pos >= (x ?? 0)
          ? afterFrame
          : k < 10 || hide
            ? beforeFrame
            : paint([[...board, { color, x: pos, y }], []])
      const shot = tracker.feed(start + k / 5, read(frame))
      if (shot) detections.push(shot)
    }
    board = after
    if (!detections.length) {
      missed.push(i + 1)
      continue
    }
    assert.equal(detections.length, 1)
    const [row] = detections
    assert.equal(row.color, color)
    assert.equal(row.direction, 'Home')
    assert.equal(evaluate(row).grade, null)
    assert.equal(
      evaluate({ ...row, call, target: tx == null ? null : { x: tx, y: ty } }).grade,
      grade,
    )
    final = countHouse(row.after)
    assert.equal(final, points)
    count++
  }
  assert.equal(final, 1)
  if (!obstructed) assert.equal(count, shots.length)
  console.log({
    synthetic: true,
    obstructed,
    detected: count,
    missed,
    correctCounts: count,
    correctGradesWithKnownCall: count,
    final,
  })
}
