// Sheet coordinates in feet. The stone travels toward positive x, button at (0,0).
import { other, time } from './curling.js'
export const calls = [
  'Draw to button',
  'Draw to target',
  'Guard',
  'Takeout',
  'Hit and stay',
  'Peel',
  'Double',
]
export const distance = (a, b = { x: 0, y: 0 }) => Math.hypot(a.x - b.x, a.y - b.y)
export const edge = 6 + 0.48 // 12-foot ring plus approximately half a stone
export const round = (v) => Math.round(v * 100) / 100
const tolerance = 0.1

// Err on the side of measuring. Only flag borderline stones that could affect points.
export function countHouse(board) {
  if (!board) return null
  const sorted = board.map((s) => ({ ...s, d: distance(s) })).sort((a, b) => a.d - b.d)
  if (!sorted.length || sorted[0].d > edge + tolerance) return 0
  const team = sorted[0].color
  const opponent = sorted.find((s) => s.color !== team)?.d ?? Infinity
  let count = 0
  for (const stone of sorted) {
    if (stone.d > edge + tolerance || stone.d > opponent + 2 * tolerance) break
    if (stone.color !== team) continue
    if (stone.d >= edge - tolerance || stone.d + 2 * tolerance >= opponent) return null
    count++
  }
  return team === 'Red' ? count : -count
}

export function countLabel(board) {
  const n = countHouse(board)
  if (!board) return 'No board'
  return n == null
    ? 'Measure needed'
    : n === 0
      ? 'Empty house'
      : (n > 0 ? 'Red ' : 'Yellow ') + Math.abs(n)
}

export function boardProblem(board) {
  if (!board) return 'Missing board'
  for (const color of ['Red', 'Yellow'])
    if (board.filter((s) => s.color === color).length > 8)
      return 'More than eight stones of one color'
  if (board.some((a, i) => board.slice(i + 1).some((b) => distance(a, b) < 0.78)))
    return 'Overlapping stones'
  return ''
}

export function evaluate(shot) {
  const { before, after, color, call, target } = shot
  const skip = (why) => ({ grade: null, why })
  if (!call) return skip('Confirm the intended shot to calculate accuracy.')
  const problem = boardProblem(before) || boardProblem(after)
  if (problem) return skip(problem + ' · check both boards.')
  const own = (board) => board.filter((s) => s.color === color)
  const theirs = (board) => board.length - own(board).length
  const removed = theirs(before) - theirs(after)
  const gain = own(after).length - own(before).length
  if (gain > 1 || removed < 0) return skip('Unexpected extra stones. Check the two boards.')
  // The shooter cannot be identified from a count alone after a promotion or a roll-out.
  const added = own(after).filter((s) => !own(before).some((b) => distance(s, b) < 0.35))
  const unchanged = own(before).every((b) => own(after).some((s) => distance(s, b) < 0.35))
  if (['Draw to button', 'Draw to target', 'Guard'].includes(call)) {
    const goal = call === 'Draw to button' ? { x: 0, y: 0 } : target
    if (!goal) return skip('Place the intended target on the diagram.')
    if (call === 'Guard' && (goal.x >= 0 || distance(goal) <= edge))
      return skip('Place the guard target in front of the house, outside the rings.')
    if (!unchanged || gain !== 1 || added.length !== 1)
      return skip('Cannot isolate the shooter. Check for a raise, a miss or an obscured stone.')
    const miss = distance(added[0], goal)
    const inHouse = distance(added[0]) <= edge
    const legal = call === 'Guard' ? !inHouse && added[0].x < 0 : inHouse
    if (Math.abs(distance(added[0]) - edge) < tolerance)
      return skip('Measure the shooter at the edge of the house.')
    return {
      grade: legal ? (miss <= 1 ? 100 : miss <= 2 ? 75 : miss <= 3 ? 50 : miss <= 4 ? 25 : 0) : 0,
      why:
        Math.round(12 * miss) +
        ' in from the called target.' +
        (legal ? '' : call === 'Guard' ? ' Not a front guard.' : ' Outside the house.'),
      missFeet: round(miss),
    }
  }
  // Generic hit calls refer to a removal from play, not just moving a stone off the button.
  if (!theirs(before)) return skip('No opposing stone on the starting board.')
  const text = removed + ' opposing stone' + (removed === 1 ? '' : 's') + ' removed.'
  if (call === 'Takeout' || call === 'Double')
    return {
      grade: Math.min(100, removed * (call === 'Double' ? 50 : 100)),
      why: text,
    }
  if (!unchanged || gain < 0)
    return skip('Cannot distinguish the shooter from a displaced teammate.')
  if (!removed) return { grade: 0, why: text }
  const stayed = gain === 1
  return {
    grade: stayed === (call === 'Hit and stay') ? 100 : 50,
    why: text + (stayed ? ' Shooter stayed in play.' : ' Shooter left play.'),
  }
}

export function checkSequence(rows) {
  let prev
  for (const row of rows) {
    if (prev && (row.arrival <= prev.arrival || row.end < prev.end))
      return 'Keep shots and ends in chronological order.'
    if (prev?.end === row.end && prev.final)
      return 'Only the last shot of an end can be its final board.'
    if (prev?.end === row.end && prev.direction !== row.direction)
      return 'Check the target house or end number at ' + time(row.arrival) + '.'
    if (row.checked && (boardProblem(row.before) || boardProblem(row.after)))
      return 'Check both boards at ' + time(row.arrival) + '.'
    if (row.final && (!row.checked || countHouse(row.after) == null))
      return 'Confirm a measurable final board at ' + time(row.arrival) + '.'
    prev = row
  }
  let expected, previousEnd
  for (const end of new Set(rows.map((r) => r.end))) {
    const shots = rows.filter((r) => r.end === end)
    if (shots.length > 16) return 'Check for extra shots in end ' + end + '.'
    let last = 0,
      hammer = previousEnd === end - 1 ? expected : null
    for (const s of shots) {
      if (!s.rock) continue
      const observed = s.rock % 2 ? other(s.color) : s.color
      if (s.rock <= last || (hammer && observed !== hammer))
        return 'Check rock numbers and colors in end ' + end + '.'
      last = s.rock
      hammer = observed
    }
    const final = shots.at(-1)
    const points = final.final ? countHouse(final.after) : null
    expected = points == null ? null : points > 0 ? 'Yellow' : points < 0 ? 'Red' : hammer
    previousEnd = end
  }
  return ''
}

export function scanEnds(rows, start) {
  const ends = []
  for (const row of rows) {
    let e = ends.at(-1)
    if (e?.number !== row.end) {
      e = {
        number: row.end,
        direction: row.direction,
        points: null,
        source: 'unknown',
        partial: true,
        shots: [],
      }
      ends.push(e)
    }
    const { arrival, checked, color, rock, call, final } = row
    if (final) {
      e.points = countHouse(row.after)
      e.source = 'Confirmed house'
      e.partial = false
    }
    if (rock) e.observedHammer = rock % 2 ? other(color) : color
    const assessment = evaluate(row)
    const at = Math.max(start, Math.round(arrival) - 12)
    e.shots.push({
      replayStart:
        row.departure != null ? Math.max(start, Math.floor(row.departure - 3)) : undefined,
      at,
      far: arrival,
      rock,
      provisional: !rock,
      color,
      called: call || 'Unknown',
      actual: row.after ? 'House · ' + countLabel(row.after) : 'Unconfirmed',
      grade: checked ? assessment.grade : null,
      why: checked ? assessment.why : 'Unverified overhead boards. Excluded from accuracy.',
      confidence: checked ? 'Med' : 'Low',
      depth: 'Overhead',
      reviewed: checked,
      evidence:
        'Arrival ' +
        time(arrival) +
        (row.departure != null
          ? ' · Outgoing stone ' + time(row.departure) + '. '
          : ' · Estimated delivery. ') +
        (checked ? 'Boards checked by member.' : 'Check the detected stones.'),
      before: checked ? describe(row.before) : null,
      after: checked ? describe(row.after) : null,
      overhead: row,
    })
  }
  return ends
}

// Only a complete, alternating end can supply numbers without a reference.
export function numberFullEnd(rows, n) {
  const end = rows.filter((s) => s.end === n)
  if (
    end.length !== 16 ||
    end.some(
      (r, i) =>
        r.direction !== end[0].direction ||
        (i && (r.color === end[i - 1].color || r.arrival - end[i - 1].arrival < 15)) ||
        (r.rock && r.rock !== i + 1),
    )
  )
    return null
  let rock = 0
  return rows.map((s) => (s.end === n ? { ...s, rock: ++rock } : s))
}

// This is a suggestion for the reviewer. Never transfer a previous grade.
// Imported CSV times mark the push. Standard timestamps mark the near hog.
export function referenceShot(game, row) {
  const matches = game.ends
    .flatMap((e) => e.shots)
    .filter((s) => {
      const arrival = s.far ?? s.at + (game.imported ? 17 : 13)
      return (
        s.team === row.color &&
        !s.provisional &&
        s.rock &&
        (!s.direction || s.direction === row.direction) &&
        Math.abs(arrival - row.arrival) <= 7
      )
    })
  if (matches.length !== 1) return null
  const s = matches[0]
  const name = (s.called || '').toLowerCase().trim()
  const call =
    calls.find((c) => c.toLowerCase() === name) ||
    (/^draw (to (the )?)?button$/.test(name)
      ? 'Draw to button'
      : /^(center|centre|corner) guard$/.test(name)
        ? 'Guard'
        : null)
  return { end: s.end, rock: s.rock, label: s.called, call, reviewed: s.reviewed }
}

function describe(board) {
  const n = countHouse(board)
  if (n == null) return null
  const house = board.filter((s) => distance(s) <= edge)
  const guards = board.filter((s) => s.x < 0 && distance(s) > edge)
  const first = house.sort((a, b) => distance(a) - distance(b))[0]
  const d = first ? distance(first) : null
  const count = (group, c) => group.filter((s) => s.color === c).length
  return {
    count: Math.abs(n),
    lying: first?.color ?? null,
    ring: !first ? null : d <= 0.5 ? 'button' : d <= 2 ? '4ft' : d <= 4 ? '8ft' : '12ft',
    summary: first
      ? 'Nearest center about ' + Math.round(d * 12) + ' in from the button.'
      : 'No stone touching the house.',
    guarded: first ? guards.some((s) => Math.abs(s.y - first.y) < 0.96) : false,
    redStones: count(house, 'Red'),
    yellowStones: count(house, 'Yellow'),
    redGuards: count(guards, 'Red'),
    yellowGuards: count(guards, 'Yellow'),
  }
}
