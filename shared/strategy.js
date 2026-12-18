import { assigned, scenarios, shotPlan } from './coaching.js'
import { teams, roles, other, mean, sum, shotType } from './curling.js'
export const ratings = ['Good', 'Defensible', 'Questionable', 'Poor']
export const phase = (s) =>
  s.rock == null ? 'Unassigned' : s.rock <= 5 ? 'Free guard' : s.rock <= 10 ? 'Middle' : 'Late'
export const stage = (s) =>
  !s.rock
    ? 'Unassigned'
    : s.rock <= 3
      ? 'Opening guards'
      : s.rock <= 5
        ? 'Last protected rocks'
        : s.rock <= 8
          ? 'Early middle'
          : s.rock <= 10
            ? 'Late middle'
            : s.rock <= 12
              ? 'Vice transition'
              : s.rock <= 14
                ? 'Skip setup'
                : s.rock === 15
                  ? 'Last without hammer'
                  : 'Hammer rock'
const category = (s) => shotType({ called: s.called })
function margin(s) {
  if (!s.entering || !s.team) return 'Unknown'
  const n = (s.entering[0] - s.entering[1]) * (s.team === 'Red' ? 1 : -1)
  return n >= 3 ? 'Leading 3+' : n <= -3 ? 'Trailing 3+' : 'Close'
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const priors = { Lead: [55, 48, 52], Second: [52, 52, 52], Vice: [52, 55, 54], Skip: [56, 58, 57] }
const baseline = {
  Hit: { openHit: 0.62, peel: 0.5, hitRoll: 0.42, double: 0.22, runback: 0.2 },
  Draw: { openDraw8: 0.58, draw4: 0.44, comeAround: 0.36, freeze: 0.25 },
  All: { guard: 0.6 },
}
// Club assumptions only. A delivery's outcome can first affect the next throw.
export function shooterForm(prior, s) {
  if (!assigned(s) || !priors[s.role]) return null
  const own = prior.filter(
    (x) =>
      x.seq < s.seq &&
      assigned(x) &&
      x.team === s.team &&
      x.role === s.role &&
      Number.isFinite(x.grade),
  )
  const rates = {},
    form = {}
  for (const [i, key] of ['Draw', 'Hit', 'All'].entries()) {
    const grades = own.filter((x) => key === 'All' || category(x) === key).map((x) => x.grade / 100)
    const base = priors[s.role][i] / 100
    const shrunk = (sum(grades) + 4 * base) / (grades.length + 4)
    form[key] = { prior: base, attempts: grades.length, shrunk }
    for (const [name, value] of Object.entries(baseline[key]))
      rates[name] = Math.round(100 * clamp(value * clamp(shrunk / base, 0.72, 1.28), 0.1, 0.88)) / 100
  }
  return { form, rates }
}
export function hammerChoices(e) {
  if (!e.hammer || !e.outcomes) return null
  const h = e.hammer === 'Red' ? 1 : -1
  const wp = (k) => (h === 1 ? e.outcomes[k] : 1 - e.outcomes[-k])
  return {
    'Blank vs one': wp(0) - wp(1),
    'Two vs one': wp(2) - wp(1),
    'Concede one vs blank': wp(-1) - wp(0),
    'Concede two vs blank': wp(-2) - wp(0),
    'Force one vs allow two': wp(2) - wp(1),
  }
}
export function situation(g, s) {
  const prior = g.ends.flatMap((e) => e.shots).filter((x) => x.seq < s.seq)
  const profile = shooterForm(prior, s)
  const end = g.ends.find((e) => e.number === s.end)
  return {
    seq: s.seq,
    rock: s.rock,
    player: s.player,
    caller: s.role === 'Skip' ? 'Skip / Vice' : 'Skip',
    hammer: s.hammer,
    called: s.called,
    callConfidence: s.callConfidence ?? null,
    before: s.before,
    phase: stage(s),
    state: margin(s),
    form: profile?.form.All.shrunk ?? null,
    priorShots: profile?.form.All.attempts ?? 0,
    team: s.team,
    profile,
    tacticalOptions: shotPlan(g, end, s),
    possibleEndScores: scenarios(g, end, s.team),
    hammerChoices: hammerChoices(end),
    history: prior
      .filter((x) => x.end === s.end)
      .slice(-6)
      .map((x) => [x.rock, x.team, x.actual || 'unknown', x.why || '']),
  }
}
export function needsPhase(g) {
  return g.ends.some((e) => !e.entering || !e.hammer || (e.points == null && !e.conceded))
}
const phaseWeight = (k) => (k <= 5 ? 0.7 : k <= 10 ? 1 : k <= 12 ? 1.25 : k <= 14 ? 1.5 : 1.9)
const ratio = (xs, p) => (xs.length ? xs.filter(p).length / xs.length : null)
function mix(list, by) {
  const out = {}
  for (const s of list) {
    const key = by(s)
    out[key] ??= { Hit: 0, Draw: 0, Guard: 0, Other: 0 }
    out[key][category(s)]++
  }
  return out
}
export function metrics(g, decisions) {
  const unknown = needsPhase(g)
  const ends = g.ends.filter((e) => e.points != null && e.hammer)
  return teams.map((team) => {
    const a = g.ends.flatMap((e) => e.shots).filter((x) => assigned(x) && x.team === team)
    const counts = Object.fromEntries(ratings.map((k) => [k, 0])),
      matrix = [0, 0, 0, 0]
    let total = 0,
      weight = 0
    for (const s of a) {
      const v = decisions[s.seq],
        i = ratings.indexOf(v?.rating)
      if (i < 0) continue
      counts[v.rating]++
      const w =
        (unknown ? phaseWeight(s.rock) : clamp(s.leverageIndex ?? s.leverage ?? 1, 0.35, 3.5)) *
        ({ High: 1, Med: 0.8, Medium: 0.8 }[v.certainty] ?? 0.25)
      total += w * [100, 70, 30, 0][i]
      weight += w
      if (s.grade != null && ['High', 'Med', 'Medium'].includes(v.certainty))
        matrix[(i >= 2 ? 2 : 0) + (s.grade >= 75 ? 0 : 1)]++
    }
    const dqi = weight ? Math.round(total / weight) : null
    const withH = ends.filter((e) => e.hammer === team),
      without = ends.filter((e) => e.hammer !== team)
    const points = (e) => e.points * (team === 'Red' ? 1 : -1)
    const transitions = g.ends.flatMap((e, i) => {
      const next = g.ends[i + 1]
      if (e.hammer !== team || e.conceded || next?.number !== e.number + 1 || !next.hammer) return []
      return [next.hammer === other(team) ? 'scored' : 'held']
    })
    const pct = (type, role) =>
      mean(a.filter((s) => category(s) === type && (!role || s.role === role)).map((s) => s.grade))
    const guards = a.filter((s) => category(s) === 'Guard')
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
        Hammer: ratio(
          withH.filter((e) => e.points !== 0),
          (e) => points(e) >= 2,
        ),
        Force: ratio(
          without.filter((e) => e.points !== 0),
          (e) => points(e) >= -1,
        ),
        'Strict force': ratio(
          without.filter((e) => e.points !== 0),
          (e) => points(e) === -1,
        ),
        Steal: ratio(without, (e) => points(e) > 0),
        'Steal defense': ratio(withH, (e) => points(e) >= 0),
      },
      execution: { Hit: pct('Hit'), Draw: pct('Draw') },
      positions: roles.map((role) => ({ role, hit: pct('Hit', role), draw: pct('Draw', role) })),
      guards: [true, false].map((h) => guards.filter((s) => s.hammer === h).length),
      guardMix: [true, false].map((h) =>
        ['cent(?:er|re)', 'corner'].map(
          (k) => guards.filter((s) => s.hammer === h && new RegExp(k, 'i').test(s.called)).length,
        ),
      ),
      peels: a.filter((s) => /peel/i.test(s.called)).length,
      held: withH.filter((e) => points(e) <= 0).length,
      scored: withH.filter((e) => points(e) > 0).length,
      flips: transitions.filter((x) => x === 'scored').length,
      retained: transitions.filter((x) => x === 'held').length,
      scoreMix: mix(
        a.filter((s) => s.entering),
        margin,
      ),
      phaseMix: mix(a, phase),
      pressureMix: mix(
        a.filter((s) => s.leverageIndex >= 1.5),
        () => 'High',
      ),
    }
  })
}

export function spotlights(g, decisions) {
  const candidates = []
  for (const e of g.ends)
    for (const s of e.shots) {
      const d = decisions[s.seq]
      if (!assigned(s) || !d || d.certainty === 'Low') continue
      const theme =
        e.number >= g.config.ends - 1
          ? 'End game'
          : margin(s) === 'Leading 3+'
            ? 'Lead protection'
            : margin(s) === 'Trailing 3+'
              ? 'Chasing'
              : s.rock <= 5
                ? 'Opening setup'
                : s.rock === 16
                  ? 'Hammer management'
                  : s.before?.doubleRisk || s.before?.guarded
                    ? 'House geometry'
                    : 'Risk and reward'
      const rank =
        Number(!!d.verified) * 4 +
        Number(ratings.indexOf(d.rating) >= 2) * 3 +
        Number(s.role === 'Skip') +
        Number(d.certainty === 'High') +
        (s.leverageIndex ?? 0)
      candidates.push({ shot: s, theme, rank })
    }
  const picks = []
  for (const c of candidates.sort((a, b) => b.rank - a.rank)) {
    if (picks.some((x) => x.shot.end === c.shot.end && x.shot.team === c.shot.team)) continue
    picks.push(c)
    if (picks.length === 14) break
  }
  for (const c of candidates) {
    if (picks.length >= 4) break
    if (!picks.includes(c)) picks.push(c)
  }
  return picks.sort((a, b) => a.shot.seq - b.shot.seq)
}
