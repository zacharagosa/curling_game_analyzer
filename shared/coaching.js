// Standard four-player curling. Tactical suggestions are conditional, never call grades.
import { after, mean, other, shotType, teams } from './curling.js'

export const sources = [
  [
    'Curling Canada · Five-rock strategy',
    'https://www.curling.ca/blog/2018/06/15/thiessen-blog-five-rock-fgz-a-positive-change-for-curling/',
    'Corner guards and the risk of a steal when playing with a lead.',
  ],
  [
    'Curling Canada · No risk, no reward',
    'https://www.curling.ca/blog/2020/03/03/no-risk-no-reward/',
    'A late blank to carry hammer into the next end.',
  ],
  [
    'USA Curling · Intro to curling',
    'https://www.usacurling.org/intro-to-curling',
    'Hammer, scoring, shot choices and sweeping.',
  ],
  [
    'World Curling · Rules of Curling',
    'https://worldcurling.org/wp-content/uploads/2026/10/Rules-of-Curling-2026.pdf',
    'Free guard zone and no-tick rules. Check which rules your club uses.',
  ],
]

export const guardRule =
  'On rocks 1–5, you cannot remove an opposing stone in the free guard zone from play. The zone is between the hog line and tee line, outside the house. A stone touching the rings can be removed. If your league uses no-tick, an opposing guard touching the center line must also stay on the line in the zone during those five rocks.'

const sign = (team) => (team === 'Red' ? 1 : -1)
const lead = (e, team) => (e.entering ? (e.entering[0] - e.entering[1]) * sign(team) : null)
export const assigned = (s) => teams.includes(s.team) && Number.isInteger(s.rock) && !s.provisional
const knownCall = (s) => s.called?.trim() && !/unknown|unclear|unseen|unconfirmed/i.test(s.called)

// No end result, later shot, shot grade or observed outcome enters the plan.
export function endPlan(g, e, team) {
  if (
    e?.entering?.length !== 2 ||
    !e.entering.every(Number.isFinite) ||
    !teams.includes(e.hammer) ||
    !teams.includes(team)
  )
    return null
  const left = Math.max(1, g.config.ends - e.number + 1)
  const margin = lead(e, team)
  const hammer = team === e.hammer
  const plan = (aim, title, opening) => ({ left, margin, hammer, aim, title, opening })
  if (left === 1) {
    if (margin < -8)
      return plan(
        'out',
        'Beyond reach in one end',
        'Check the score and game length. Eight is the most a team can score in one end.',
      )
    if (margin < 0 || (!hammer && !margin)) {
      const need = -margin
      const title = need
        ? (hammer ? 'Score ' : 'Steal ') +
          need +
          ' to tie' +
          (need < 8 ? ', ' + (need + 1) + ' to win' : '')
        : 'Steal one to win'
      if (!hammer)
        return plan(
          'steal',
          title,
          need > 1
            ? 'A single steal falls short. Build staggered center cover and get several counters into play before the skip throws.'
            : 'Put up a center guard, then hide a stone high in the four-foot. Make the last draw curl around cover.',
        )
      return need === 1
        ? plan(
            'two',
            title,
            'Build a second point off a corner. Keep a draw path to tie if the deuce disappears.',
          )
        : plan(
            'build',
            title,
            'Use corner cover and spread counters to both sides. Every one-for-one trade leaves fewer stones to close the gap.',
          )
    }
    if (!margin)
      return plan(
        'single',
        'One wins the game',
        'Keep a side open for the last draw. Clear center cover when legal and trade exposed counters.',
      )
    if (margin === 1)
      return plan(
        'clean',
        'Deny the winning two',
        hammer
          ? 'A blank wins. Keep a draw path open against a steal and avoid leaving backing for a freeze.'
          : 'One against ties it. Keep their stones separated from cover, then remove the second scoring threat.',
      )
    return plan(
      'clean',
      'Make them score ' + margin + ' just to tie',
      'Play in the rings and trade stones. Keep rocks out of play when safe and deny freezes onto your own deep stones.',
    )
  }
  if (hammer) {
    if (margin >= 2)
      return plan(
        'clean',
        'Keep the lead and a clear draw',
        'Start in the rings. Once legal, clear center guards before hunting a second point. A clean blank retains hammer.',
      )
    if (margin < -1)
      return plan(
        'build',
        'Build a multiple score',
        'Start with a corner guard and draw behind it. Consider a second corner if the middle is safe. Keep an exit for the last draw.',
      )
    if (left === 2 && margin === 0)
      return plan(
        'blank',
        'Two or hammer in the last',
        'Two buys a cushion. A clean blank keeps last rock tied, while taking one leaves you defending a one-point lead.',
      )
    if (left === 2 && margin === -1)
      return plan(
        'two',
        'Try to take the lead',
        'Scoring two puts you one up without hammer. A single leaves you tied without it. Compare the blank before taking one.',
      )
    return plan(
      'two',
      'Create a second point',
      'Work off a corner to separate the counters. Keep the center open for a draw if the opponent takes away the second point.',
    )
  }
  if (margin >= 2)
    return plan(
      'force',
      'Limit them to one',
      'Start top four and keep their corner guards from becoming cover for a second counter. Peel when legal if the house is safe.',
    )
  if (margin <= -2 && left <= 2)
    return plan(
      'steal',
      'Press for a steal',
      'Guard the center and come around high in the four-foot. Forcing one would leave a deficit of ' +
        (1 - margin) +
        ' with one end left.',
    )
  if (margin < 0)
    return plan(
      'pressure',
      'Make them draw for one',
      'Build center cover and bury one high. If they establish two counters, remove the second threat before adding another guard.',
    )
  return plan(
    'force',
    'Force a single or steal',
    'Use the top four to narrow their scoring space. A center guard offers more steal pressure if you can defend their corners.',
  )
}

// Compare end scores from one team's perspective. These are not shot make probabilities.
export function scenarios(g, e, team) {
  const p = endPlan(g, e, team)
  if (!p) return []
  const points = [-2, -1, 0, 1, 2]
  if (p.left === 1 && Math.abs(p.margin) >= 2) {
    for (const k of [-p.margin, -p.margin + (p.margin > 0 ? -1 : 1)])
      if (Math.abs(k) <= 8 && !points.includes(k)) points.push(k)
  }
  return points
    .sort((a, b) => a - b)
    .map((points) => {
      const next = points > 0 ? other(team) : points < 0 ? team : e.hammer
      const d = p.margin + points
      const red = after(p.left, p.margin * sign(team), e.hammer, points * sign(team))
      return {
        points,
        label:
          points === 0
            ? 'Blank'
            : (points > 0 ? (p.hammer ? 'Score ' : 'Steal ') : p.hammer ? 'Give up ' : 'Allow ') +
              Math.abs(points),
        state:
          p.left === 1
            ? d === 0
              ? 'Tied · extra end'
              : d > 0
                ? 'Win'
                : 'Loss'
            : d === 0
              ? 'Tied'
              : d > 0
                ? 'Up ' + d
                : 'Down ' + -d,
        next: p.left === 1 && d !== 0 ? null : next,
        win: team === 'Red' ? red : 1 - red,
      }
    })
}

export function priorForm(g, s) {
  if (!assigned(s) || !knownCall(s)) return null
  const family = shotType({ called: s.called })
  if (family === 'Other') return null
  const grades = g.ends
    .flatMap((e) => e.shots)
    .filter(
      (x) =>
        x.seq < s.seq &&
        assigned(x) &&
        x.player === s.player &&
        knownCall(x) &&
        shotType({ called: x.called }) === family &&
        Number.isFinite(x.grade),
    )
    .map((x) => x.grade)
  return { family, attempts: grades.length, average: mean(grades) }
}

export function shotPlan(g, e, s) {
  if (!assigned(s)) return null
  const p = endPlan(g, e, s.team)
  const b = s.before,
    own = b?.lying === s.team,
    theirs = b?.lying === other(s.team)
  const family = shotType({ called: s.called })
  const remaining = 8 - Math.ceil(s.rock / 2)
  const previous = e.shots.find((a) => assigned(a) && a.rock === s.rock - 1 && a.seq < s.seq)
  const priorCall =
    previous && knownCall(previous) ? previous.team + ' called ' + previous.called.toLowerCase() : null
  const advice = (option, miss) => ({
    plan: p,
    remaining,
    priorCall,
    option,
    miss,
    protected: s.rock <= 5,
  })
  if (!p || p.aim === 'out')
    return advice(
      'Confirm the score, hammer and game length before choosing how much risk to take.',
      'Identify shot stone and the opponent’s easiest reply before choosing weight.',
    )
  const chase = ['two', 'blank', 'build'].includes(p.aim)
  const protect = ['clean', 'single', 'force'].includes(p.aim)
  const needsMany = p.left === 1 && p.margin < -1
  if (s.rock === 16) {
    if (needsMany)
      return advice(
        'Count the stones that could score after a removal. Compare a raise or double with a draw. A draw can add at most one if you already lie shot.',
        'Work back from the tying count. Ignore a simpler shot if its best result still loses.',
      )
    if (p.left === 1 && p.margin > 0)
      return advice(
        'If the current count already wins, throw through. Otherwise remove just enough opposing counters to protect the lead.',
        'Avoid disturbing a stone that limits the steal.',
      )
    if (p.left === 1 && p.margin === 0)
      return advice(
        'If you already count, throw through. Otherwise compare the open hit and stay with the wider draw path. One is enough.',
        'On the hit, keep the shooter in. On the draw, identify the back edge of the winning area.',
      )
    if (p.left === 1 && p.margin === -1)
      return advice(
        'If lying one, compare drawing a second to win with protecting the tie. If they count, first find a shot that scores at least one.',
        'When drawing for two, avoid any path that can move your shot stone. A blank loses.',
      )
    if (own)
      return advice(
        'If your counter is safe, compare drawing a second with leaving the count alone. Check whether a wreck can promote an opposing stone.',
        'Choose the path that misses your counter even if the stone overcurls.',
      )
    if (theirs && b.guarded)
      return advice(
        'Compare the draw to the scoring side with a tap on a reachable stone. Check whether a second opponent stone would still count.',
        'Call the weight needed to beat shot stone. A light wreck can leave the entire steal intact.',
      )
    if (p.aim === 'clean' || p.aim === 'blank' || /blank|through/i.test(s.called))
      return advice(
        'With an empty house, compare throwing through and taking one. With a lone open opponent stone, compare rolling out and staying.',
        'Count every stone first. A roll-out with a second opposing counter left in play gives up a steal.',
      )
    return advice(
      'If facing a steal, compare the available draw area with a hit and stay. Check who counts after the hit rolls out.',
      'Choose the path with more room for error. Call the minimum weight to score before the throw.',
    )
  }
  if (s.rock === 15) {
    if (needsMany)
      return advice(
        'Count how many can still score. Look for a raise or removal that brings enough stones into the count and leaves cover.',
        'Avoid opening a double on the counters you need to tie.',
      )
    if (own || p.aim === 'steal')
      return advice(
        'If lying shot, block the easiest hit or draw. If chasing, compare a freeze with a hit and roll under cover.',
        'Stagger the guard so the last throw cannot run it straight onto your counter.',
      )
    return advice(
      'Ask which reply gives them two. Compare removing the second counter with drawing shot behind cover.',
      'Leave the skip one difficult scoring route. Check for a double or a tap back before settling on the line.',
    )
  }
  if (s.rock <= 5) {
    if (
      s.rock === 2 &&
      chase &&
      previous &&
      knownCall(previous) &&
      shotType(previous) === 'Guard' &&
      /cent(er|re)/i.test(previous.called)
    )
      return advice(
        'If their center guard stayed out of the rings, leave it in play. A corner offers a second scoring area but lets them come around first. Draw top four now if that threat outweighs the extra point.',
        'On the draw, stay high enough to deny backing. On the corner, leave the center draw path open. Check where their first rock stopped before judging the call.',
      )
    if (family === 'Hit')
      return advice(
        'Check whether the target touches the rings. If it is a protected guard, ' +
          (chase
            ? 'compare a corner guard with a draw around it.'
            : 'compare a top-four draw with playing around the guard.') +
          ' An exposed counter can be hit.',
        'Agree on a roll that keeps your next path open. Verify the target on replay before judging legality.',
      )
    if (chase)
      return advice(
        'Compare the draw into the middle with a corner guard. If you already have a corner, come around it high unless the center needs attention.',
        'Keep the corner far enough out to leave a draw lane and close enough to hide behind. Avoid sliding into the rings.',
      )
    if (p.aim === 'steal' || p.aim === 'pressure')
      return advice(
        'If the center is open, guard it. With cover in place, draw high in the four-foot before they can peel.',
        'Ask for a high finish. A deep stone can give the other team backing for a freeze.',
      )
    return advice(
      p.hammer
        ? 'Play a top-eight draw off the center line or remove an exposed counter. Leave room to draw on the other side.'
        : 'Compare a top-four draw with a center guard. The draw gives them a stone to hit but leaves less cover for a big end.',
      'Stay above the tee line so the opponent cannot easily freeze onto backing.',
    )
  }
  if (theirs && (b.count >= 2 || b.guarded))
    return advice(
      b.doubleRisk
        ? 'Check for a double. If the angle is thin, compare a freeze to their nearest counter.'
        : 'Compare a freeze on their shot stone with opening a path through the guards. Count what they score on a miss.',
      needsMany
        ? 'Preserve enough counters to tie. A trade that removes your scoring chance is too costly.'
        : 'Favor contact with shot stone over a deep draw that leaves them another scoring path.',
    )
  if (own && b.doubleRisk)
    return advice(
      'Check the double angle before adding a counter. Guard the contact point or split your scoring stones to opposite sides.',
      'Keep the guard off the runback line into your own stone.',
    )
  if (protect)
    return advice(
      'If the middle is cluttered, compare peeling the key guard with removing a counter. Clear cover first only if the count is safe.',
      'On a peel, roll the shooter out too. A jam can leave new cover or promote their stone.',
    )
  if (chase)
    return advice(
      'If lying one, bring the next counter in on the other side. If they own the middle, compare a hit and roll to cover with a freeze.',
      'Separate counters to deny a double. Keep one usable path for last rock.',
    )
  return advice(
    'With shot stone, guard their easiest path. Otherwise compare drawing around cover with a freeze on the high side.',
    'Keep the guard off a direct runback line. On a freeze, aim for the side that limits their tap.',
  )
}

// Only count complete, labeled lead pairs. "Draw behind guard" describes a draw.
export function teamReport(g, team, decisions = {}) {
  const shots = g.ends.flatMap((e) => e.shots).filter((s) => assigned(s) && s.team === team)
  const scored = g.ends.filter((e) => teams.includes(e.hammer) && Number.isFinite(e.points))
  const withLast = scored.filter((e) => e.hammer === team)
  const first = scored.filter((e) => e.hammer !== team)
  const pts = (e) => sign(team) * e.points
  const stolen = first.filter((e) => pts(e) > 0)
  const singles = withLast.filter((e) => pts(e) === 1)
  const forces = first.filter((e) => pts(e) === -1)
  const allowed = withLast.filter((e) => pts(e) < 0)
  const multiples = withLast.filter((e) => pts(e) >= 2)
  const big = first.filter((e) => pts(e) <= -2)
  const blank = withLast.filter((e) => pts(e) === 0)
  const openers = g.ends
    .filter((e) => e.hammer === team && e.entering && lead(e, team) < 0)
    .flatMap((e) => {
      const pair = [2, 4].map((n) => e.shots.find((s) => s.rock === n))
      return pair.every((s) => s && assigned(s) && s.team === team && knownCall(s)) ? pair : []
    })
  const corners = openers.filter((s) => shotType(s) === 'Guard' && /corner/i.test(s.called))
  const madeRisk = shots.filter(
    (s) => ['Questionable', 'Poor'].includes(decisions[s.seq]?.rating) && s.grade >= 75,
  )
  const missedGood = shots.filter(
    (s) => decisions[s.seq]?.rating === 'Good' && s.grade != null && s.grade < 50,
  )
  const firstShot = (e) => e?.shots.find((s) => assigned(s) && s.team === team)
  const lastShot = (e) => e?.shots.findLast((s) => assigned(s) && s.team === team)
  const topics = []
  const add = (s, label) => {
    const clips = topics.at(-1).clips
    if (s && !clips.some((c) => c.shot === s)) clips.push({ shot: s, label })
  }
  const format = (n, d) => (d ? n + ' / ' + d : '—')
  const stats = [
    ['Scored 2+', format(multiples.length, withLast.length)],
    ['Gave up steals', format(allowed.length, withLast.length)],
    ['Stole', format(stolen.length, first.length)],
    ['Allowed 2+', format(big.length, first.length)],
  ]
  if (openers.length >= 4 && !corners.length) {
    const title = 'Try a corner when chasing with hammer'
    let change =
      'None of the ' +
      openers.length +
      ' lead calls while trailing with hammer was labeled a corner guard. Try one when the middle is safe, then draw behind it to build a second point.'
    const drill =
      'Start two down with hammer. Play the first six rocks twice, once with a corner and once with an early draw. Compare the cover you kept and the draw lanes you left.'
    const example = openers.find((s) => madeRisk.includes(s))
    const success = openers.find((s) => multiples.some((e) => e.number === s.end))
    if (success) {
      change +=
        ' You still scored ' +
        Math.abs(g.ends.find((e) => e.number === success.end).points) +
        ' in end ' +
        success.end +
        '. Compare how that opening developed.'
    }
    topics.push({ title, change, drill, clips: [] })
    add(example || openers[0], example ? 'Risky call made' : 'Opening')
    add(success, 'Scored 2+')
  }
  if (allowed.length) {
    const title = 'Keep an escape with hammer'
    const change =
      'You gave up ' +
      -allowed.reduce((sum, e) => sum + pts(e), 0) +
      ' ' +
      (allowed.length === 1 && pts(allowed[0]) === -1 ? 'point' : 'points') +
      ' on steals. Before chasing the deuce, agree which draw path you can still use for a single if the middle closes.'
    const drill =
      'Start with an opponent counter under a center guard. Play your last two stones three times. Compare clearing the guard first with drawing around it. Count how often you escape the steal.'
    topics.push({ title, change, drill, clips: [] })
    add(lastShot(allowed[0]), 'Steal against')
  }
  if (stolen.length) {
    const title = 'Know when to stop adding cover'
    const points = stolen.reduce((n, e) => n + pts(e), 0)
    const change =
      'You stole ' +
      points +
      (points === 1 ? ' point' : ' points') +
      ' across ' +
      stolen.length +
      ' ' +
      (stolen.length === 1 ? 'end' : 'ends') +
      '. Look for the moment a top-four counter does enough on its own. Extra guards can give a trailing team cover.'
    const drill =
      'Play the same last four stones twice without hammer. First steal while tied, then defend a three-point lead. Compare guarding the center with clearing their second threat.'
    topics.push({ title, change, drill, clips: [] })
    add(lastShot(stolen[0]), 'Steal setup')
    if (blank.length) add(lastShot(blank[0]), 'Blank')
  }
  if (multiples.length) {
    const title = 'Repeat the setup for two'
    const change =
      'You scored multiple points in ' +
      multiples.length +
      ' of ' +
      withLast.length +
      ' completed hammer ends. Look for the first chance to split your counters and leave the other skip without a double.'
    const drill =
      'Start with a corner guard and one counter. Add a second stone, then give the opposition a hit. Can you leave a scoring stone in play and a draw for two?'
    topics.push({ title, change, drill, clips: [] })
    add(firstShot(multiples[0]), 'Setup')
    add(lastShot(multiples[0]), 'Finish')
  }
  if (big.length) {
    const title = 'Take away their second point'
    const change =
      'Without hammer, you allowed multiple points in ' +
      big.length +
      ' of ' +
      first.length +
      ' completed ends. Once they hide a counter, check their easiest route to two before adding more center cover.'
    const drill =
      'Give the other team a buried corner counter. Play the last six rocks twice. Compare peeling the guard with drawing top four. Can you hold them to one?'
    const worst = big.reduce((a, b) => (pts(a) < pts(b) ? a : b))
    topics.push({ title, change, drill, clips: [] })
    add(firstShot(worst), 'Defend')
    add(lastShot(worst), 'Last reply')
  }
  if (singles.length || blank.length) {
    topics.push({
      title: 'Weigh one against keeping hammer',
      change:
        'With last rock, you took one in ' +
        singles.length +
        ' of ' +
        withLast.length +
        ' completed ends and blanked ' +
        blank.length +
        '. Check what each choice would leave on the scoreboard. If a blank needs a thin hit, compare the cost of a steal.',
      drill:
        'Start tied with two ends to play and a lone opposing counter. Try a hit and roll out, then a hit and stay. Trade roles and play the last end from both scores.',
      clips: [],
    })
    add(lastShot(singles.at(-1)), 'Single')
    add(lastShot(blank.at(-1)), 'Blank')
  }
  if (forces.length) {
    topics.push({
      title: 'Find the shot that denied two',
      change:
        'The opponents took one in ' +
        forces.length +
        ' of their ' +
        first.length +
        ' completed hammer ends. Check whether you took away a second point or they chose to settle for one.',
      drill:
        'Play the last six shots without hammer. Give the other team a corner guard and a counter. Try to make them use their last stone to score one.',
      clips: [],
    })
    add(lastShot(forces[0]), 'Before the single')
  }
  if (!topics.length) {
    const title = 'Choose the miss before the throw'
    const change =
      'Pick the opponent’s easiest reply, then choose the side of the target that takes it away. Ask the sweepers to call weight early on an unfamiliar path.'
    const drill =
      'Pause before the release. Name the easiest shot, the dangerous miss and a second option. Play the clip and compare the reply with your prediction.'
    topics.push({ title, change, drill, clips: [] })
    add(shots[0], 'Opening')
  }
  // Contrast the call with execution once, independent of the team outcome.
  const { clips } = topics[0]
  const miss = missedGood.sort((a, b) => Math.abs(b.own ?? 0) - Math.abs(a.own ?? 0))[0]
  if (madeRisk.length && !clips.some((c) => madeRisk.includes(c.shot)))
    clips.push({ shot: madeRisk[0], label: 'Risky call made' })
  if (miss && !clips.some((c) => c.shot === miss)) clips.push({ shot: miss, label: 'Good call missed' })
  return { stats, topics, openers: openers.length, corners: corners.length }
}
