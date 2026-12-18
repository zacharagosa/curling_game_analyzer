import { restoreTimeline } from './timeline.js'
export const quickLimit = 24
export const teams = ['Red', 'Yellow'],
  roles = ['Lead', 'Second', 'Vice', 'Skip']
export const other = (t) => (t === 'Red' ? 'Yellow' : t === 'Yellow' ? 'Red' : null)
export const verdict = (n) =>
  n == null
    ? 'Ungraded'
    : ['Missed', 'Mostly missed', 'Partial', 'Mostly made', 'Made'][n / 25] || 'Ungraded'
export const mean = (values) => {
  const v = values.filter(Number.isFinite)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}
export const sum = (xs) => xs.reduce((a, b) => a + b, 0)
export const time = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((v, i) => (i ? String(v).padStart(2, '0') : v))
    .join(':')
export function seconds(str) {
  if (!/^(?:\d+:)?[0-5]?\d:[0-5]\d$/.test(str)) throw Error('Use h:mm:ss for times.')
  return str.split(':').reduce((a, v) => a * 60 + Number(v), 0)
}
export function videoId(input) {
  let id = input.trim()
  if (!/^[\w-]{11}$/.test(id)) {
    let u
    try {
      u = new URL(id.includes('://') ? id : 'https://' + id)
    } catch {}
    id =
      u?.hostname === 'youtu.be'
        ? u.pathname.slice(1)
        : /(^|\.)youtube\.com$/.test(u?.hostname)
          ? u.searchParams.get('v') || u.pathname.match(/^\/(?:live|embed|shorts)\/([\w-]+)/)?.[1]
          : ''
  }
  if (!id || !/^[-\w]{11}$/.test(id)) throw Error('Enter a valid YouTube URL or video ID.')
  return id
}
export function cluster(detections) {
  const list = []
  for (const shot of [...detections].sort((a, b) => a.at - b.at)) {
    const last = list.at(-1)
    if (last && shot.at - last.at < 15) {
      if (!last.color && shot.color) Object.assign(last, shot)
      last.stick ||= shot.stick
    } else list.push({ ...shot })
  }
  return list
}
export const slotTeam = (hammer, rock) => (rock % 2 ? other(hammer) : hammer)
// Sequence alignment with penalties for missed, spurious and conflicting observations.
export function align(detections, hammer, shift = 0) {
  const list = cluster(detections),
    memo = new Map()
  function solve(i, k) {
    if (i === list.length || k > 16) return { cost: (list.length - i) * 4, rows: [] }
    const key = i + ':' + k
    if (memo.has(key)) return memo.get(key)
    const d = list[i],
      clash = d.color && hammer && d.color !== slotTeam(hammer, k)
    const match = solve(i + 1, k + 1),
      gap = solve(i, k + 1),
      noise = solve(i + 1, k)
    const best = [
      { cost: match.cost + (clash ? 3 : 0), rows: [{ ...d, rock: k }, ...match.rows] },
      { cost: gap.cost + 1.4, rows: gap.rows },
      { cost: noise.cost + 4, rows: noise.rows },
    ].sort((a, b) => a.cost - b.cost)[0]
    memo.set(key, best)
    return best
  }
  return solve(0, 1)
    .rows.map((s) => ({ ...s, rock: s.rock + shift }))
    .filter((s) => s.rock >= 1 && s.rock <= 16)
}

const standard = [0.01, 0.025, 0.07, 0.165, 0.05, 0.34, 0.27, 0.055, 0.015]
const clean = [0.005, 0.015, 0.05, 0.13, 0.11, 0.38, 0.25, 0.05, 0.01]
const aggressive = [0.018, 0.038, 0.09, 0.174, 0.025, 0.275, 0.275, 0.08, 0.025]
// Rows are hammer margins -4 through +4. Columns are steals of 4 through scores of 4.
const last = [
  [0.06, 0.1, 0.13, 0.18, 0.01, 0.11, 0.15, 0.15, 0.11],
  [0.04, 0.08, 0.13, 0.17, 0.01, 0.15, 0.18, 0.16, 0.08],
  [0.03, 0.05, 0.1, 0.17, 0.015, 0.2, 0.3, 0.1, 0.035],
  [0.015, 0.035, 0.08, 0.16, 0.02, 0.3, 0.29, 0.075, 0.025],
  [0.008, 0.02, 0.08, 0.2, 0.05, 0.44, 0.18, 0.018, 0.004],
  [0.005, 0.015, 0.05, 0.14, 0.18, 0.37, 0.19, 0.04, 0.01],
  [0.003, 0.012, 0.035, 0.11, 0.24, 0.37, 0.18, 0.04, 0.01],
  [0.002, 0.008, 0.03, 0.09, 0.3, 0.36, 0.16, 0.04, 0.01],
  [0.001, 0.004, 0.025, 0.08, 0.35, 0.34, 0.15, 0.04, 0.01],
]
const memo = new Map()
const sign = (t) => (t === 'Red' ? 1 : -1)
export function win(left, d, h) {
  if (!h || d == null) return null
  if (left <= 0) return d === 0 ? (h === 'Red' ? 0.67 : 0.33) : Number(d > 0)
  const key = [left, d, h].join()
  if (memo.has(key)) return memo.get(key)
  const margin = d * sign(h)
  const p =
    left === 1
      ? last[Math.max(0, Math.min(8, margin + 4))]
      : margin >= 2
        ? clean
        : margin <= -2
          ? aggressive
          : standard
  const wp = sum(p.map((v, i) => v * after(left, d, h, (i - 4) * sign(h)))) / sum(p)
  memo.set(key, wp)
  return wp
}
export function after(left, d, h, points) {
  return win(left - 1, d + points, points > 0 ? 'Yellow' : points < 0 ? 'Red' : h)
}
// One hammer stone remains. Enumerate feasible scoring outcomes in hammer coordinates.
export function finalStone(h, b) {
  if (!b || b.count == null || (!b.lying && b.count > 0)) return null
  const n = b.count,
    blocked = b.guarded || b.ring === 'button'
  const outcomes = new Map()
  function add(points, p) {
    const k = points * sign(h)
    outcomes.set(k, (outcomes.get(k) || 0) + p)
  }
  if (!n) {
    add(1, 0.73)
    add(0, 0.27)
  } else if (b.lying === h) {
    add(Math.min(8, n + 1), blocked ? 0.42 : 0.64)
    add(n, blocked ? 0.58 : 0.36)
  } else {
    const make = blocked ? 0.36 : 0.61
    add(-n, 1 - make - 0.09)
    add(n > 1 ? 1 - n : 0, 0.09)
    add(1, make)
  }
  return [...outcomes]
}
export function boardWP(left, d, h, k, b) {
  const base = win(left, d, h)
  if (base == null || k === 0 || !b) return base
  const dist = finalStone(h, b)
  if (!dist) return base
  const exact = sum(dist.map(([delta, p]) => p * after(left, d, h, delta)))
  const t = k / 15,
    weight = t * t * (3 - 2 * t)
  const guards = (b.redGuards ?? 0) - (b.yellowGuards ?? 0)
  const parity = (k % 2 ? 1 : -1) * sign(h) * 0.008
  const setup = Math.max(-0.06, Math.min(0.06, guards * 0.012)) + parity
  return Math.max(0, Math.min(1, base + (exact - base) * weight + setup * t * (1 - t) * 4))
}
export const method =
  'Club League uses a heuristic score and hammer model with about 27% steals, 5% blanks and 67% extra-end hammer wins. House position, guards and turn order blend into a discrete last-rock estimate. It is not a trained predictor. Calls, split timings and win probabilities are estimates from sampled silent frames and game state. Missing observations can leave changes unattributed.'
export function recalculate(game) {
  let score = [0, 0],
    hammer = game.config.hammer,
    seq = 0,
    adjust = 0
  const shots = []
  let priorEnd = 0
  for (const e of game.ends) {
    if (e.number !== priorEnd + 1) {
      score = null
      hammer = null
    }
    priorEnd = e.number
    if (!score && e.observedScore) score = e.observedScore

    if (e.hammerOverride) hammer = e.hammerOverride
    else hammer ||= e.observedHammer
    e.hammer = hammer || null
    e.entering = score
    const d = score && score[0] - score[1],
      left = Math.max(1, game.config.ends - e.number + 1)
    e.startWP = win(left, d, hammer)
    e.after =
      score && e.points != null
        ? [score[0] + Math.max(0, e.points), score[1] + Math.max(0, -e.points)]
        : null
    e.outcomes =
      d != null && hammer
        ? Object.fromEntries(
            Array.from({ length: 17 }, (_, i) => [i - 8, after(left, d, hammer, i - 8)]),
          )
        : null
    e.endWP = e.outcomes?.[e.points] ?? null
    e.count = e.shots.length
    e.warning = e.count !== 16 && !e.conceded
    let prev = e.startWP
    for (const s of e.shots) {
      const known = Number.isInteger(s.rock) && s.rock >= 1 && s.rock <= 16
      const team = (known && slotTeam(hammer, s.rock)) || s.color || null
      const role = known ? roles[Math.floor((s.rock - 1) / 4)] : null
      Object.assign(s, {
        seq: ++seq,
        end: e.number,
        team,
        role,
        teamRock: known ? Math.ceil(s.rock / 2) : null,
        player: (team || 'Unknown') + (role ? ' ' + role : ' · Unassigned'),
        hammer: hammer && team ? hammer === team : null,
        direction: e.direction,
        entering: score,
        check: !known || !team || !!(s.color && s.color !== team),
        final:
          known &&
          s === e.shots.at(-1) &&
          (s.rock === 16 || (!e.partial && e.points != null) || !!e.conceded),
        time: time(s.at),
        url: 'https://www.youtube.com/watch?v=' + game.config.video + '&t=' + Math.floor(s.at) + 's',
        verdict: verdict(s.grade),
      })
      s.endNote = s.final ? e.note : null
      s.wpBefore = known ? prev : null
      if (known && d != null && hammer) {
        if (s.rock === 16 && s.before) {
          const previous = e.shots[e.shots.indexOf(s) - 1]
          if (previous?.rock === 15 && !previous.after) {
            previous.wpAfter = boardWP(left, d, hammer, 15, s.before)
            previous.wpa = previous.wpAfter - previous.wpBefore
            previous.own = previous.team ? previous.wpa * sign(previous.team) : null
            s.wpBefore = previous.wpAfter
          }
        }
        s.wpAfter =
          s.final && e.endWP != null ? e.endWP : boardWP(left, d, hammer, Math.min(s.rock, 15), s.after)
        if (s.rock === 16 && e.points == null && !e.conceded) s.wpAfter = null
      } else s.wpAfter = null
      s.wpa = s.wpAfter != null && s.wpBefore != null ? s.wpAfter - s.wpBefore : null
      s.own = s.wpa != null && team ? s.wpa * sign(team) : null
      s.leverage =
        known && e.outcomes ? Math.abs(e.outcomes[1] - e.outcomes[-1]) * (0.5 + s.rock / 16) : null
      if (s.importedWP) {
        const { before, after, wpa, own } = s.importedWP
        Object.assign(s, { wpBefore: before, wpAfter: after, wpa, own })
        if (s === e.shots[0]) e.startWP = before
        if (s === e.shots.at(-1)) e.endWP = after
      }
      prev = s.wpAfter
      shots.push(s)
    }
    if (e.conceded) {
      e.after ??= e.entering
      e.endWP = Number(e.conceded === 'Yellow')
      if (prev != null) adjust += e.endWP - prev
    }
    score = e.after
    hammer = e.points == null ? null : e.points > 0 ? 'Yellow' : e.points < 0 ? 'Red' : hammer
  }
  const first = game.ends[0]?.startWP,
    end = game.ends.at(-1),
    final = end?.endWP
  game.method = game.imported
    ? 'The chart preserves the original CSV probabilities and changes. End score corrections do not rewrite those estimates.'
    : method +
      (game.config.quality === 'Quick'
        ? ' Quick uses overlapping clips. Timings are approximate. Calls and execution are observed together.'
        : '')
  game.sanity = {
    first,
    final,
    concession: adjust,
    residual:
      first != null && final != null
        ? final - first - sum(shots.map((s) => s.wpa ?? 0)) - adjust
        : null,
  }
  game.summary = {
    lastScore: end?.after || end?.entering || null,
    pending: shots.filter((s) => s.provisional).length,
    assigned: shots.filter((s) => s.rock != null).length,
    score: game.ends.length ? score : null,
    conceded: end?.conceded,
    winner: end?.conceded
      ? other(end.conceded)
      : end?.number >= game.config.ends && score && score[0] !== score[1]
        ? teams[Number(score[1] > score[0])]
        : null,
    total: seq,
    graded: shots.filter((s) => s.grade != null).length,
    quality: game.config.quality,
    confidence: Object.fromEntries(
      ['High', 'Med', 'Low'].map((c) => [c, shots.filter((s) => s.confidence === c).length]),
    ),
    shooting: Object.fromEntries(
      teams.map((t) => [t, mean(shots.filter((s) => s.team === t).map((s) => s.grade))]),
    ),
  }
  game.leaders = teams.flatMap((team) =>
    roles.map((role) => {
      const a = shots.filter((s) => s.team === team && s.role === role)
      return {
        team,
        role,
        count: a.length,
        pct: mean(a.map((s) => s.grade)),
        wpa: a.some((s) => s.own != null) ? sum(a.map((s) => s.own || 0)) : null,
        back: mean(a.map((s) => s.back)),
        hog: mean(a.map((s) => s.hog)),
      }
    }),
  )
  game.swings = shots
    .filter((s) => s.wpa != null)
    .sort((a, b) => Math.abs(b.wpa) - Math.abs(a.wpa))
    .slice(0, 12)
    .map((s) => s.seq)
  return game
}
export function editedGame(game, edits) {
  const g = structuredClone(game)
  restoreTimeline(g)
  for (const s of g.ends.flatMap((e) => e.shots)) {
    const patch = edits[s.at]
    if (!Object.hasOwn(s, 'originalBack')) s.originalBack = s.back ?? null
    if (!Object.hasOwn(s, 'originalHog')) s.originalHog = s.hog ?? null
    if (patch)
      for (const key of ['grade', 'called', 'actual', 'note', 'reviewed', 'hog', 'back', 'timingFlag'])
        if (Object.hasOwn(patch, key)) s[key] = patch[key]
    s.timingEdited = (s.back ?? null) !== s.originalBack || (s.hog ?? null) !== s.originalHog
    s.edited = !!patch || !!s.importedEdit || !!s.edited
  }
  return recalculate(g)
}
const pct = (n) => (n == null ? '' : (100 * n).toFixed(3))
function cell(x) {
  let s = typeof x === 'object' && x ? JSON.stringify(x) : String(x ?? '')
  if (typeof x === 'string' && /^\s*[=+@-]/.test(s) && !Number.isFinite(Number(s))) s = "'" + s
  return '"' + s.replaceAll('"', '""') + '"'
}
export function csv(g) {
  const header =
    'Seq,End,Rock #,Team,Position,Player,Team Rock #,Hammer,Score Entering,Called Shot (est.),Actual Shot,Verdict,Score (%),Confidence,Back-to-Hog (s),Hog-to-Hog (s),House After,WP Before (%),WP After (%),WPA Red (%),WPA Shooter (%),Leverage,Call Verdict,Call Reasoning,Clip Time,Clip URL,Pass Depth,Execution Reasoning,Note,Reviewed,Provisional,Evidence,Edited,Original Back-to-Hog (s),Original Hog-to-Hog (s),Check split'
  return [
    header,
    ...g.ends.flatMap((e) =>
      e.shots.map((s) => {
        const v = g.strategy?.decisions?.[s.seq]
        return [
          s.seq,
          s.end,
          s.rock,
          s.team,
          s.role,
          s.player,
          s.teamRock,
          s.hammer,
          s.entering?.join('–'),
          s.called,
          s.actual,
          s.verdict,
          s.grade,
          s.confidence,
          s.back?.toFixed(1),
          s.hog?.toFixed(1),
          s.after,
          pct(s.wpBefore),
          pct(s.wpAfter),
          pct(s.wpa),
          pct(s.own),
          s.leverage,
          v?.rating,
          v?.reason,
          s.time,
          s.url,
          s.depth,
          s.why,
          s.note,
          s.reviewed,
          s.provisional || false,
          s.evidence,
          s.edited,
          Object.hasOwn(s, 'originalBack') ? s.originalBack : s.back,
          Object.hasOwn(s, 'originalHog') ? s.originalHog : s.hog,
          s.timingFlag,
        ]
          .map(cell)
          .join(',')
      }),
    ),
  ].join('\r\n')
}

export function shotType(s) {
  const name = s.called || s.actual || ''
  if (/hit|peel|take.?out|run.?back|raise|double/i.test(name)) return 'Hit'
  if (/draw|freeze|tap|come[ -]?around/i.test(name)) return 'Draw'
  if (/guard/i.test(name)) return 'Guard'
  return 'Other'
}
