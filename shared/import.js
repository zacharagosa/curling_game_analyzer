import { videoId, seconds, recalculate, teams, roles, slotTeam, mean } from './curling.js'
import { metrics, ratings } from './strategy.js'

// The original reviewer uses quoted commas, escaped double quotes and multiline notes.
function table(source) {
  const rows = []
  let quoted = false,
    row = [],
    field = ''
  const text = source.replace(/^\uFEFF/, '')
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? '\n'
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (ch === ',' || ch === '\n' || ch === '\r')) {
      row.push(field.trim())
      field = ''
      if (ch !== ',') {
        if (row.some(Boolean)) rows.push(row)
        row = []
      }
    } else field += ch
  }
  const header = rows.shift()
  if (
    quoted ||
    !header ||
    !rows.length ||
    rows.length > 192 ||
    !['End', 'Rock #', 'Clip URL', 'Clip Time', 'Team', 'Score (%)'].every((k) => header.includes(k))
  )
    throw Error('Choose a shot CSV with end, rock, team, grade and YouTube clip columns.')
  return rows.map((values, i) => {
    if (values.length !== header.length) throw Error('Wrong column count in shot ' + (i + 1) + '.')
    return Object.fromEntries(header.map((k, j) => [k, values[j]]))
  })
}
const number = (x, min, max) => {
  if (!x) return null
  const n = Number(x.replace(/%$/, ''))
  if (!Number.isFinite(n) || n < min || n > max) throw Error('Invalid number in the shot CSV.')
  return n
}
const percent = (x, min = 0) => (x ? number(x, min, 100) / 100 : null)
const yes = (x) => /^(yes|true|1)$/i.test(x)
const team = (x) => teams.find((t) => t.toLowerCase() === x?.toLowerCase()) || null

export function readShots(source) {
  const rows = table(source)
  const privateClip = (row) =>
    row['Clip URL']?.match(/^\/api\/games\/([\w-]{1,120})\/movie#t=\d+$/)?.[1]
  const recordingId = privateClip(rows[0])
  const video = recordingId ? null : videoId(rows[0]['Clip URL'])
  const ends = new Map(),
    times = new Set()
  for (const row of rows) {
    const n = Number(row.End),
      rock = number(row['Rock #'], 1, 16),
      color = team(row.Team)
    if (
      !Number.isInteger(n) ||
      n < 1 ||
      n > 12 ||
      (rock != null && !Number.isInteger(rock)) ||
      (!color && !yes(row.Provisional))
    )
      throw Error('Check the end, rock and team fields.')
    if (recordingId ? privateClip(row) !== recordingId : videoId(row['Clip URL']) !== video)
      throw Error('Choose shots from a single video.')
    const clipTime = seconds(row['Clip Time'])
    const at = row['Shot Timestamp'] ? seconds(row['Shot Timestamp']) : clipTime
    if (clipTime > 86400) throw Error('Check the replay time.')
    if (times.has(at) || at > 86400) throw Error('Check for repeated or out-of-range clip times.')
    times.add(at)
    if (!ends.has(n))
      ends.set(n, { number: n, points: null, source: 'unknown', direction: null, shots: [] })
    const e = ends.get(n)
    if (rock && e.shots.some((s) => s.rock === rock))
      throw Error('Repeated rock number in end ' + n + '.')
    const grade = number(row['Score (%)'], 0, 100)
    if (grade != null && grade % 25) throw Error('Use grades from 0 to 100 in steps of 25.')
    const confidence = { High: 'High', Medium: 'Med', Med: 'Med', Low: 'Low' }[row.Confidence] || 'Low'
    const called = row['Called Shot'] || row['Called Shot (est.)'] || ''
    const actual = row['Actual Shot'] || ''
    const before = percent(row['WP Before (%)']),
      after = percent(row['WP After (%)'])
    const wpa =
      percent(row['WPA Red (%)'], -100) ?? (before != null && after != null ? after - before : null)
    const own =
      percent(row['WPA Shooter (%)'], -100) ??
      (wpa != null && color ? wpa * (color === 'Red' ? 1 : -1) : null)
    const incoming = row['Score Entering']?.match(/^(\d+)\s*[-–]\s*(\d+)$/)
    if (incoming) e.observedScore = incoming.slice(1).map(Number)
    e.shots.push({
      at,
      ...(row['Shot Timestamp'] ? { replayStart: clipTime } : {}),
      deliveryStart: number(row['Delivery Start (s)'], 0, 86400),
      rock,
      color,
      called,
      actual,
      grade,
      confidence,
      original: actual,
      importedWP: { before, after, wpa, own },
      importedEdit: yes(row.Edited),
      provisional: yes(row.Provisional),
      back: number(row['Back-to-Hog (s)'], 0, 60),
      hog: number(row['Hog-to-Hog (s)'], 0, 60),
      timingFlag: yes(row['Check split']),
      originalBack: number(row['Original Back-to-Hog (s)'] ?? row['Back-to-Hog (s)'], 0, 60),
      originalHog: number(row['Original Hog-to-Hog (s)'] ?? row['Hog-to-Hog (s)'], 0, 60),
      why: row['Execution Reasoning'],
      note: row.Note,
      reviewed: yes(row.Reviewed),
      importedCall: ratings.includes(row['Call Verdict'])
        ? { rating: row['Call Verdict'], reason: row['Call Reasoning'] }
        : null,
      evidence: row.Evidence,
      depth: 'Imported CSV',
      status: grade == null ? 'observed' : 'graded',
    })
  }
  const sorted = [...ends.values()].sort((a, b) => a.number - b.number)
  for (const e of sorted) {
    e.shots.sort((a, b) => a.at - b.at)
    e.start = e.shots[0].at
    e.end = e.shots.at(-1).at
    const hammer = teams.filter((h) => e.shots.every((s) => !s.rock || slotTeam(h, s.rock) === s.color))
    e.observedHammer = hammer.length === 1 ? hammer[0] : null
    e.partial = e.shots.length < 16
  }
  const replays = sorted.flatMap((e) => e.shots.map((s) => s.replayStart ?? s.at))
  const start = Math.max(0, Math.min(...times, ...replays) - 25)
  const g = recalculate({
    id: (video || recordingId) + '-' + start + '-csv',
    title: 'Red vs. Yellow · ' + video,
    created: new Date().toISOString(),
    config: {
      video,
      source: recordingId ? 'mp4' : 'youtube',
      recordingId,
      start,
      end: Math.max(...times, ...replays) + 35,
      quality: 'Imported',
      ends: Math.max(8, sorted.at(-1).number),
      hammer: null,
    },
    imported: true,
    ends: sorted,
  })
  g.strategy = importedReview(g)
  return g
}

// Summaries are calculated from the imported calls. No additional model is needed.
export function importedReview(g) {
  const shots = g.ends.flatMap((e) => e.shots)
  const decisions = {}
  for (const s of shots)
    if (s.importedCall)
      decisions[s.seq] = {
        ...s.importedCall,
        seq: s.seq,
        caller: s.role === 'Skip' ? 'Skip / Vice' : 'Skip',
        certainty: s.confidence,
      }
  if (!Object.keys(decisions).length) return null
  const cards = metrics(g, decisions)
  const major = shots.find((s) => s.seq === g.swings[0])
  const opener = g.ends[0]
  const early = g.ends.slice(0, 4)
  const run =
    early.length === 4 &&
    early.every(
      (e) => e.hammer && e.points && Math.sign(e.points) === (e.hammer === 'Yellow' ? 1 : -1),
    ) &&
    early.every((e) => e.hammer === opener.hammer)
  const lead =
    run && early[3].after
      ? (opener.hammer === 'Yellow' ? 'Red' : 'Yellow') +
        ' stole in each of the first four ends. The score reached ' +
        early[3].after.join('–') +
        ' before the fifth.'
      : opener.points
        ? (opener.points > 0 ? 'Red' : 'Yellow') +
          ' opened with ' +
          Math.abs(opener.points) +
          ' in the first end.'
        : ''
  const swing =
    major && major.wpa
      ? 'The largest swing came on rock ' +
        major.rock +
        ' of end ' +
        major.end +
        '. ' +
        major.player +
        ' (' +
        major.actual.toLowerCase() +
        ') moved Red’s win probability ' +
        (major.wpa > 0 ? 'up ' : 'down ') +
        Math.abs(major.wpa * 100).toFixed(1) +
        ' percentage points.'
      : ''

  const review = {
    imported: true,
    theme: lead || 'Game strategy',
    decisions,
    cards,
    unknown: cards[0].unknown,
    overview:
      swing +
      ' ' +
      cards
        .map((c) => {
          const a = shots.filter((s) => s.team === c.team && decisions[s.seq])
          const good = a.filter((s) => decisions[s.seq].rating === 'Good')
          const made = good.filter((s) => s.grade >= 75).length
          return (
            c.team + ' executed ' + made + ' of ' + good.length + ' calls rated Good at 75% or better.'
          )
        })
        .join(' '),
    caveat:
      'Original call verdicts and reasoning. Decision scores use shot confidence as a proxy for call certainty.',
    ends: g.ends.map((e) => ({
      number: e.number,
      chronology: teams
        .map((t) => {
          const scores = e.shots.filter((s) => s.team === t).map((s) => s.grade)
          const m = mean(scores)
          return t + ' ' + (m == null ? 'ungraded' : m.toFixed(1) + '%')
        })
        .join(' · '),
      ...Object.fromEntries(
        teams.map((t) => {
          const choice = e.shots
            .filter((s) => s.team === t && decisions[s.seq]?.reason)
            .sort((a, b) => Math.abs(b.wpa) - Math.abs(a.wpa))[0]
          return [t, choice ? 'Rock ' + choice.rock + ' · ' + decisions[choice.seq].reason : null]
        }),
      ),
    })),
  }
  for (const c of cards) {
    const a = shots.filter((s) => s.team === c.team)
    const ordered = roles
      .map((role) => ({ role, pct: mean(a.filter((s) => s.role === role).map((s) => s.grade)) }))
      .filter((r) => r.pct != null)
      .sort((a, b) => b.pct - a.pct)
    const missed = a.filter(
      (s) => s.grade != null && s.grade < 50 && decisions[s.seq]?.rating === 'Good',
    )
    const risk = a.filter((s) => ['Questionable', 'Poor'].includes(decisions[s.seq]?.rating))
    const comparison =
      c.execution.Hit != null && c.execution.Draw != null
        ? ' Hits averaged ' +
          c.execution.Hit.toFixed(1) +
          '% and draws ' +
          c.execution.Draw.toFixed(1) +
          '%.'
        : ''
    review[c.team] = {
      summary: missed.length + ' good calls finished below 50% execution.' + comparison,
      strengths: ordered.length
        ? ordered[0].role + ' had the highest shooting average at ' + ordered[0].pct.toFixed(1) + '%.'
        : 'No player grades available.',
      improvements: risk.length
        ? 'Review ' +
          risk.length +
          ' risky decisions, starting with end ' +
          risk[0].end +
          ', rock ' +
          risk[0].rock +
          '.'
        : 'No calls rated questionable or poor.',
    }
  }
  return review
}
