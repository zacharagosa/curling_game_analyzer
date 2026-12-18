import { teams, mean, sum } from './curling.js'
export const ratings = ['Good', 'Defensible', 'Questionable', 'Poor']
export const phase = (s) => (s.rock <= 5 ? 'Free guard' : s.rock <= 12 ? 'Middle' : 'Late')
const category = (s) =>
  /hit|peel|take.?out|runback/i.test(s.called)
    ? 'Hit'
    : /guard/i.test(s.called)
      ? 'Guard'
      : /draw|freeze|tap/i.test(s.called)
        ? 'Draw'
        : 'Other'
function margin(s) {
  if (!s.entering || !s.team) return 'Unknown'
  const n = (s.entering[0] - s.entering[1]) * (s.team === 'Red' ? 1 : -1)
  return n >= 3 ? 'Leading 3+' : n <= -3 ? 'Trailing 3+' : 'Close'
}
// Only earlier deliveries enter the form estimate. Six virtual attempts stabilize small samples.
export function situation(g, s) {
  const prior = g.ends.flatMap((e) => e.shots).filter((x) => x.seq < s.seq)
  const own = prior.filter((x) => x.player === s.player && x.grade != null)
  const form = (6 * 0.6 + sum(own.map((x) => x.grade / 100))) / (6 + own.length)
  const end = g.ends.find((e) => e.number === s.end)
  const t = s.team === 'Red' ? 1 : -1
  const ev =
    end.outcomes && s.team
      ? Object.fromEntries(
          ['Draw', 'Hit', 'Guard'].map((option, i) => {
            // Illustrative one-step branches, with costs for congested hits and protected buttons.
            const success = Math.max(
              0.12,
              Math.min(
                0.9,
                form + [s.before?.guarded ? -0.12 : 0, s.before?.doubleRisk ? -0.12 : 0.03, 0.08][i],
              ),
            )
            const made = [1, s.hammer ? 2 : 1, s.hammer ? 2 : 1][i] * t
            const miss = [-1, -2, -1][i] * t
            const red = success * end.outcomes[made] + (1 - success) * end.outcomes[miss]
            return [
              option,
              { success, redPointsMade: made, redPointsMiss: miss, ownWin: t === 1 ? red : 1 - red },
            ]
          }),
        )
      : null
  return {
    seq: s.seq,
    rock: s.rock,
    player: s.player,
    caller: s.role === 'Skip' ? 'Vice' : 'Skip',
    hammer: s.hammer,
    called: s.called,
    before: s.before,
    phase: phase(s),
    state: margin(s),
    form,
    priorShots: own.length,
    ev,
    history: prior.filter((x) => x.end === s.end).map((x) => x.team + ' ' + (x.actual || 'unknown')),
  }
}
const ratio = (xs, p) => (xs.length ? xs.filter(p).length / xs.length : null)
function mix(list, by) {
  const out = {}
  for (const s of list) {
    const key = by(s),
      k = category(s)
    out[key] ??= { Hit: 0, Draw: 0, Guard: 0, Other: 0 }
    out[key][k]++
  }
  return out
}
export function metrics(g, decisions) {
  const unknown = g.ends.some((e) => e.points == null || !e.entering || !e.hammer)
  return teams.map((team) => {
    const a = g.ends.flatMap((e) => e.shots).filter((x) => x.team === team)
    const judged = a.filter((s) => decisions[s.seq])
    const counts = Object.fromEntries(ratings.map((k) => [k, 0])),
      matrix = [0, 0, 0, 0]
    let total = 0,
      weight = 0
    for (const s of judged) {
      const v = decisions[s.seq],
        i = ratings.indexOf(v.rating)
      counts[v.rating]++
      const w =
        (unknown ? 1 + s.rock / 16 : Math.max(0.01, s.leverage ?? 0)) *
        { High: 1, Med: 0.75, Low: 0.45 }[v.certainty]
      total += w * [100, 75, 40, 0][i]
      weight += w
      if (s.grade != null) matrix[(i >= 2 ? 2 : 0) + (s.grade >= 75 ? 0 : 1)]++
    }
    const dqi = weight ? Math.round(total / weight) : null
    const ends = g.ends.filter((e) => e.points != null && e.hammer)
    const withH = ends.filter((e) => e.hammer === team),
      without = ends.filter((e) => e.hammer !== team)
    const points = (e) => e.points * (team === 'Red' ? 1 : -1)
    const pct = (type, close = false) =>
      mean(
        a.filter((s) => category(s) === type && (!close || margin(s) === 'Close')).map((s) => s.grade),
      )
    return {
      team,
      unknown,
      dqi,
      tier:
        dqi == null
          ? 'Unrated'
          : dqi >= 85
            ? 'Strong'
            : dqi >= 70
              ? 'Solid'
              : dqi >= 50
                ? 'Mixed'
                : 'Poor',
      counts,
      matrix,
      efficiency: {
        Hammer: ratio(withH, (e) => points(e) >= 2),
        Force: ratio(without, (e) => points(e) === -1),
        Steal: ratio(without, (e) => points(e) > 0),
        'Steal defense': ratio(withH, (e) => points(e) >= 0),
      },
      execution: { Hit: pct('Hit'), Draw: pct('Draw'), 'Close hit': pct('Hit', true) },
      guards: [true, false].map(
        (h) => a.filter((s) => s.hammer === h && category(s) === 'Guard').length,
      ),
      held: withH.filter((e) => points(e) <= 0).length,
      scored: withH.filter((e) => points(e) > 0).length,
      scoreMix: mix(a, margin),
      phaseMix: mix(a, phase),
    }
  })
}
