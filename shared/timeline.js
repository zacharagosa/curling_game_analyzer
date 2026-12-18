// Clip times are from the full stream. Reject bad labels instead of guessing an offset.
export function parseClock(value) {
  if (typeof value !== 'string' || !/^(?:\d+:[0-5]\d|\d+):[0-5]\d$/.test(value)) return null
  return value.split(':').reduce((n, x) => n * 60 + Number(x), 0)
}

function overlay(value) {
  const found = value?.match(/\bred\s*:?\s*(\d+)\b.*?\byellow\s*:?\s*(\d+)\b.*?\bend\s*:?\s*(\d+)\b/i)
  return found && found.slice(1).map(Number)
}

// Look for a matching score across a clip boundary. A reset or a conflicting
// reading never counts as points. Track the clock separately from shot times.
function boundaries(sections) {
  const states = new Map()
  function add(n, score, at) {
    if (!n || n > 13 || (n === 1 && score.some(Boolean))) return
    if (!states.has(n)) states.set(n, { score, at })
    else if (states.get(n)?.score.join() !== score.join()) states.set(n, null)
  }
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i]
    if (a.end < b.start) continue
    const left = overlay(a.scoreboardAtEnd),
      right = overlay(b.scoreboardAtStart)
    if (left && right && left.join() === right.join()) add(left[2], left.slice(0, 2), b.start)
    // A cropped overlay can still corroborate the totals when its end label is missing.
    for (const [partial, full] of [
      [a.scoreboardAtEnd, right],
      [b.scoreboardAtStart, left],
    ]) {
      if (!full || /\bend\b/i.test(partial)) continue
      const other = overlay(partial + ' END ' + full[2])
      if (other?.join() === full.join()) add(full[2], full.slice(0, 2), b.start)
    }
    for (const check of b.checks || []) {
      const score = overlay(check.score)
      if (score && score.join() === right?.join() && check.at >= a.start && check.at < b.end)
        add(score[2], score.slice(0, 2), check.at)
    }
  }
  return states
}
export function repeatedScores(sections) {
  return new Map([...boundaries(sections)].map(([n, v]) => [n, v?.score]))
}

export function pointsBetween(before, after) {
  if (!before || !after) return null
  const r = after[0] - before[0],
    y = after[1] - before[1]
  return r >= 0 && y >= 0 && r + y <= 8 && !(r && y) ? r - y : null
}

// Keep useful partial observations without inventing the slot or player.
// Fully identified ends and user corrections take precedence over raw scans.
export function timeline(sections, config, complete = []) {
  const ends = new Map(complete.map((e) => [e.number, e]))
  const seen = complete.flatMap((e) => (e.shots.length ? e.shots : e.detections || [])).map((s) => s.at)
  const states = boundaries(sections)
  const rows = new Map()
  const badges = new Set()
  for (const s of sections) {
    for (const d of s.deliveries || []) {
      const n = d.end,
        at = parseClock(d.at),
        far = parseClock(d.far)
      const timingFlag = far != null && (far - at < 10 || far - at > 16)
      if (
        !Number.isInteger(n) ||
        n < 1 ||
        n > config.ends ||
        ends.has(n) ||
        at == null ||
        at < Math.max(config.start, s.start) ||
        at >= Math.min(config.end, s.end) ||
        (far != null &&
          (far > s.end ||
            far > config.end ||
            far - at < 6 ||
            far - at > 22 ||
            (timingFlag && !d.broom?.trim()))) ||
        !d.evidence?.trim() ||
        seen.some((t) => Math.abs(t - at) < 15)
      )
        continue
      if (!rows.has(n)) rows.set(n, [])
      const list = rows.get(n)
      if (list.length >= 16) continue
      seen.push(at)
      list.push({
        ...d,
        at,
        far,
        timingFlag,
        rock: null,
        hog: far == null ? null : far - at,
        back: null,
        original: d.actual,
        observedDirection: d.direction,
        observationConfidence: d.confidence,
        confidence: 'Low',
        provisional: true,
        depth: 'Quick · approximate clip time',
        status: 'observed',
      })
    }
  }
  for (const [n, state] of states) if (state && n <= config.ends) badges.add(n)
  if (!rows.size && !complete.length && badges.size < 2) return []
  const last = Math.min(config.ends, Math.max(0, ...rows.keys(), ...badges, ...ends.keys()))
  for (let n = 1; n <= last; n++) {
    if (ends.has(n)) continue
    const list = (rows.get(n) || []).sort((a, b) => a.at - b.at)
    const directions = new Set(list.map((d) => d.direction).filter(Boolean))
    const here = states.get(n),
      next = states.get(n + 1)
    const points = pointsBetween(here?.score, next?.score)
    const start = here?.at ?? list[0]?.at ?? (n === 1 ? config.start : null)
    ends.set(n, {
      number: n,
      partial: true,
      points,
      source: points == null ? 'unknown' : 'provisional',
      note:
        points == null
          ? 'Check the recording for the result.'
          : 'Estimated from matching scoreboard readings.',
      observedHammer: null,
      direction: directions.size === 1 ? list[0].direction : null,
      start,
      end: next?.at ?? list.at(-1)?.far ?? null,
      observedScore: here?.score ?? null,
      shots: list,
      detections: [],
    })
  }
  return [...ends.values()].sort((a, b) => a.number - b.number)
}

export function restoreTimeline(game) {
  if (
    game.config.quality === 'Quick' &&
    game.filmReview &&
    game.sections?.length &&
    !game.timelineVersion &&
    !game.strategy
  ) {
    game.ends = timeline(game.sections, game.config, game.ends)
    game.timelineVersion = 1
    return true
  }
  return false
}
