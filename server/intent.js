import { slotTeam } from '../shared/curling.js'
import { endPlan, guardRule } from '../shared/coaching.js'

// A broom is a line of delivery. The intended finish may be several metres beyond it.
export const readTarget =
  'Separate the destination from the line of delivery. A tap on the button, a stone or a patch of ice often marks the target, followed by a move to set the line for curl. Standing in front of the house or setting the broom beside a guard is insufficient evidence of guard weight. Look for an explicit short target, weight signal or lane to close. Check for a later change of call. Interpret the signals in the pre-shot position. Do not substitute the tactically ideal shot for the call or assume the shot was made.'

// Allow only structured facts from the pre-shot house. Even its free-text summary
// could mention the subsequent outcome. The score is the score entering this end.
export function callContext(config, end, shot, before) {
  const team = slotTeam(end.hammer, shot.rock) || shot.color || null
  const remaining = 16 - shot.rock
  const state = {
    end: end.number,
    scheduledEnds: config.ends,
    enteringRedYellow: end.entering ?? null,
    hammer: end.hammer ?? null,
    thrower: team,
    rock: shot.rock,
    ownStonesAfterThis: Math.floor(remaining / 2),
    opponentStonesAfterThis: Math.ceil(remaining / 2),
    before: before
      ? Object.fromEntries(
          [
            'lying',
            'count',
            'ring',
            'guarded',
            'redStones',
            'yellowStones',
            'redGuards',
            'yellowGuards',
            'doubleRisk',
          ].map((key) => [key, before[key] ?? null]),
        )
      : null,
  }
  const plan = endPlan({ config }, end, team)
  const hints = [
    'Pre-shot situation (stone counts assume normal alternating play): ' + JSON.stringify(state),
    readTarget,
    'Cross-check the house in the clip. Treat missing scores as unknown and use the board and remaining rocks even when the scoreboard is unreadable.',
  ]
  if (plan) hints.push('Possible end objective, not proof of intent: ' + plan.title + '.')
  if (shot.rock <= 5) hints.push(guardRule)
  if (shot.rock === 16) {
    hints.push(
      'This is the hammer shot. There is no reply to guard against. Compare scoring, removing shot rock, drawing to save the end, or blanking.',
    )
  } else if (shot.rock >= 13) {
    if (shot.rock === 15)
      hints.push(
        'This is the last stone before the opponent’s hammer. Which reply is the caller trying to leave?',
      )
    if (team && before?.lying === team && before.count > 0) {
      hints.push(
        'Already counting. Compare drawing another counter against covering an exposed scoring stone. Check whether existing guards already close the lane, whether the draw could leave a double and what a hit would leave.',
      )
      if (before.guarded)
        hints.push(
          'Shot rock is guarded. A button tap followed by a broom outside cover supports a draw to add a point. A guard still needs a credible uncovered threat or clear short-weight signal.',
        )
    } else if (team && before?.lying && before.lying !== team) {
      hints.push(
        'The opponent is counting. Compare drawing shot, freezing, raising or removing their stone before reading a guard.',
      )
    }
  }
  return hints.join(' ') + ' '
}
