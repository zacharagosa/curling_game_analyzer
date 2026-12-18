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
// The analysis timestamp identifies a shot. Seeking must never move that key.
// Original CSV clip times mark the push, whereas automated detections mark near hog.
export function replayCue(config, s, view = 'Delivery') {
  const { at, deliveryStart, replayStart } = s
  let target = at
  if (!s.marker) {
    if (view === 'Broom') target = at - 25
    else if (view === 'House') target = Number.isFinite(s.far) ? s.far : at + 14
    else if (view === 'Delivery') {
      if (Number.isFinite(replayStart)) target = replayStart
      else if (Number.isFinite(deliveryStart) && deliveryStart >= at - 10 && deliveryStart < at)
        target = deliveryStart - 1
      else target = at - (config.quality === 'Imported' || s.status === 'confirmed' ? 1 : 6)
    }
  }
  return Math.max(config.start, Math.min(config.end, Math.floor(target)))
}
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
  const rank = (d) => Number(Number.isFinite(d.far)) * 1e6 + Number(!!d.color) * 1e4 + (d.edge || 0)
  for (const d of [...detections].sort((a, b) => a.at - b.at)) {
    const last = list.at(-1)
    if (!last || d.at - last.at >= 18) list.push({ ...d })
    else {
      const stick = last.stick || d.stick
      const best = rank(d) > rank(last) ? d : last
      list[list.length - 1] = { ...best, stick }
    }
  }
  return list
}
export const slotTeam = (hammer, rock) => (rock % 2 ? other(hammer) : hammer)
export function stickHistory(ends) {
  const history = {}
  for (const e of ends) {
    if (e.shots.length !== 16 || !e.hammer || e.shots.some((s) => s.check || s.provisional)) continue
    for (const s of e.shots)
      if (s.stick && s.team && s.role) {
        const key = s.team + ' ' + s.role
        history[key] = (history[key] || 0) + 1
      }
  }
  return history
}

// Preserve every observation when there is room. Prefer a missing slot in a long gap.
function assignment(list, hammer, history) {
  const memo = new Map()
  function solve(i, k, previous) {
    if (i === list.length) return { cost: 0, rows: [] }
    const key = [i, k, previous].join()
    if (memo.has(key)) return memo.get(key)
    const d = list[i]
    const more = list.length - i > 17 - k
    let best = { cost: Infinity }
    if (more) {
      const skip = solve(i + 1, k, previous)
      best = { cost: skip.cost + (d.color ? 6 : 0) + (d.far != null ? 3 : 0), rows: skip.rows }
    }
    const last = Math.min(16, Math.max(k, 17 - list.length + i))
    for (let rock = k; rock <= last; rock++) {
      const team = slotTeam(hammer, rock)
      let cost = team && d.color && team !== d.color ? 25 : 0
      if (d.stick && team) {
        if (history[team + ' ' + roles[Math.floor((rock - 1) / 4)]] >= 2) cost -= 2
        else if (roles.some((role) => history[team + ' ' + role] >= 3)) cost += 3
      }
      if (rock > k) {
        cost += rock - k
        if (previous >= 0) {
          const dt = (d.at - list[previous].at) / (rock - k + 1)
          cost += dt < 26 ? 12 : dt < 38 ? 2 : dt < 52 ? 0.5 : 0
          if ((rock - k) % 2 && d.color && d.color === list[previous].color) cost -= 0.5
        } else cost += 1
      }
      const next = solve(i + 1, rock + 1, i)
      if (next.cost + cost < best.cost)
        best = { cost: next.cost + cost, rows: [{ ...d, rock }, ...next.rows] }
    }
    memo.set(key, best)
    return best
  }
  return solve(0, 1, -1)
}
export function align(detections, hammer, shift = 0, history = {}) {
  const list = cluster(detections)
  return assignment(list, hammer, history)
    .rows.map((s) => ({ ...s, rock: s.rock + shift }))
    .filter((s) => s.rock >= 1 && s.rock <= 16)
}
// A partial sequence cannot resolve whether the missing throw came first or last.
export function inferHammer(detections) {
  const list = cluster(detections)
  if (list.length !== 16 || list.filter((d) => d.color).length < 6) return null
  const choices = teams
    .map((team) => ({ team, cost: assignment(list, team, {}).cost }))
    .sort((a, b) => a.cost - b.cost)
  return choices[0].cost <= 25 && choices[1].cost - choices[0].cost >= 100 ? choices[0].team : null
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
      : margin >= 3
        ? clean
        : margin <= -3
          ? aggressive
          : standard
  const wp = sum(p.map((v, i) => v * after(left, d, h, (i - 4) * sign(h)))) / sum(p)
  memo.set(key, wp)
  return wp
}
export function after(left, d, h, points) {
  return win(left - 1, d + points, points > 0 ? 'Yellow' : points < 0 ? 'Red' : h)
}
// A final delivery cannot give away more counters than the opponent lies.
// Every branch is a signed end score in Red coordinates.
export function finalStone(h, b, left = 1, d = 0) {
  if (
    !h ||
    !Number.isInteger(b?.count) ||
    b.count < 0 ||
    b.count > 8 ||
    (b.count && !teams.includes(b.lying))
  )
    return null
  const n = b.count,
    own = h === 'Red' ? b.redStones : b.yellowStones
  const results = new Map()
  const add = (points, p) => {
    if (p <= 0) return
    const k = points * sign(h) || 0
    results.set(k, (results.get(k) || 0) + p)
  }
  const margin = d * sign(h)
  if (!n) {
    const blank = left === 1 ? (margin > 0 ? 0.98 : 0.15) : margin > 0 ? 0.65 : 0.27
    add(0, blank)
    add(1, 1 - blank)
  } else if (b.lying === h) {
    const blank = n === 1 && left > 1 && margin > 0 ? 0.14 : 0
    add(Math.min(8, n + 1), 0.44)
    add(n - 1, 0.06 + blank)
    add(n, 0.5 - blank)
  } else {
    let make = n === 1 ? 0.64 : n === 2 ? 0.46 : 0.34
    if (b.guarded) make = n > 1 ? 0.24 : ['button', '4ft'].includes(b.ring) ? 0.34 : 0.43
    else if (b.ring === '12ft') make = Math.min(0.78, make + 0.08)
    // A single open counter can be rolled out for a blank. A second point requires backing.
    const blank = n === 1 && !own && !b.guarded && left > 1 ? make * (margin >= 0 ? 0.26 : 0.08) : 0
    const two = own > 0 ? make * 0.18 : 0
    const cut = n >= 2 ? (1 - make) * 0.26 : 0
    add(0, blank)
    add(2, two)
    add(1, make - blank - two)
    add(1 - n, cut)
    add(-n, 1 - make - cut)
  }
  return [...results]
}
export function boardWP(left, d, h, k, b) {
  const base = win(left, d, h)
  if (base == null || k <= 0 || !b) return base
  const dist = finalStone(h, b, left, d)
  if (!dist) return base
  const value = (points) => after(left, d, h, points)
  if (k >= 15) return sum(dist.map(([points, p]) => p * value(points)))
  const mu = sum(dist.map(([points, p]) => points * p))
  const variance = sum(dist.map(([points, p]) => (points - mu) ** 2 * p))
  const t = (15 - k) / 14
  const turn = k % 2 === 0 ? -0.72 * sign(h) * (b.count ? 1 : 0.65) : 0
  const stones = (b.redStones ?? 0) - (b.yellowStones ?? 0),
    guards = (b.redGuards ?? 0) - (b.yellowGuards ?? 0)
  const center = mu + turn + t * (0.12 * stones + 0.08 * guards)
  const sigma = Math.max(0.25, Math.sqrt(variance) * (1 - t) + 1.65 * t)
  const weights = Array.from({ length: 9 }, (_, i) => Math.exp(-0.5 * ((i - 4 - center) / sigma) ** 2))
  const conditional = sum(weights.map((p, i) => p * value(i - 4))) / sum(weights)
  const prior = Math.min(0.95, t ** 1.05)
  return prior * base + (1 - prior) * conditional
}
// Use only the pre-shot board. Without a count the +/- one end-score contrast is a fallback.
export function spreadBefore(left, d, h, rock, b) {
  if (!h || d == null || !rock) return null
  const valid = Number.isInteger(b?.count) && (!b.count || teams.includes(b.lying))
  const branch = (team) => {
    const n = valid && b.lying === team ? Math.min(8, b.count + 1) : 1
    if (!valid || rock === 16) return after(left, d, h, n * sign(team))
    const field = team === 'Red' ? 'redStones' : 'yellowStones'
    return boardWP(left, d, h, rock, {
      ...b,
      lying: team,
      count: n,
      [field]: Math.min(8, (b[field] || 0) + 1),
    })
  }
  return Math.abs(branch('Red') - branch('Yellow'))
}
export const method =
  'Club League estimates use score, hammer and remaining ends. A board-based scoring distribution blends into discrete last-rock outcomes. Leverage compares possible scoring shifts with a tied opening end. An extra end gives hammer a 67% baseline. These are heuristics. Calls, timings and house positions are estimated from silent frames. Missing observations may leave changes unattributed.'
export function recalculate(game) {
  const hasScore = game.ends.some((e) => Number.isInteger(e.points) || e.observedScore)
  const standardSpread = spreadBefore(game.config.ends, 0, 'Red', 16, null)
  let score = game.ends[0]?.observedScore ?? (hasScore ? [0, 0] : null),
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
    const pairs = new Map()
    for (const s of e.shots) {
      s.identityWarning = false
      if (!s.rock || s.provisional) continue
      const key = Math.floor((s.rock - 1) / 4) + '-' + (s.rock % 2)
      const partner = pairs.get(key)
      if (partner && partner.stick != null && s.stick != null && partner.stick !== s.stick)
        partner.identityWarning = s.identityWarning = true
      pairs.set(key, s)
    }
    let prev = e.startWP
    let priorBoard = null
    for (const s of e.shots) {
      const known = Number.isInteger(s.rock) && s.rock >= 1 && s.rock <= 16
      const team = (known && slotTeam(hammer, s.rock)) || s.color || null
      const role = known ? roles[Math.floor((s.rock - 1) / 4)] : null
      const cue = replayCue(game.config, s) - (game.config.mediaOffset || 0)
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
        check:
          !known || !team || s.identityWarning || !!s.colorConflict || !!(s.color && s.color !== team),
        final:
          known &&
          !e.processing &&
          s === e.shots.at(-1) &&
          (s.rock === 16 || (!e.partial && e.points != null) || !!e.conceded),
        time: time(cue),
        url: game.config.video
          ? 'https://www.youtube.com/watch?v=' + game.config.video + '&t=' + cue + 's'
          : '/api/games/' +
            encodeURIComponent(game.config.recordingId || game.id) +
            '/movie#t=' +
            cue,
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
      s.leverage = known ? spreadBefore(left, d, hammer, s.rock, s.before ?? priorBoard) : null
      s.leverageIndex = s.leverage != null && standardSpread ? s.leverage / standardSpread : null
      priorBoard = s.after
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
      for (const key of [
        'grade',
        'called',
        'actual',
        'note',
        'reviewed',
        'hog',
        'back',
        'timingFlag',
        'replayStart',
      ])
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
    'Seq,End,Rock #,Team,Position,Player,Team Rock #,Hammer,Score Entering,Called Shot (est.),Actual Shot,Verdict,Score (%),Confidence,Back-to-Hog (s),Hog-to-Hog (s),House After,WP Before (%),WP After (%),WPA Red (%),WPA Shooter (%),Leverage,Call Verdict,Call Reasoning,Clip Time,Clip URL,Pass Depth,Execution Reasoning,Note,Reviewed,Provisional,Evidence,Edited,Original Back-to-Hog (s),Original Hog-to-Hog (s),Check split,Shot Timestamp,Delivery Start (s)'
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
          time(s.at - (g.config.mediaOffset || 0)),
          s.deliveryStart == null ? null : s.deliveryStart - (g.config.mediaOffset || 0),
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
