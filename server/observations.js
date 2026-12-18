// A direction always names the destination. Left/right are from the thrower's view.
const away =
  'Away target: TL delivery toward camera, BL near hog moving left to right. BR target, entry from left, shooter left is up. TR broom matches shooter left/right.'
const home =
  'Home target: TR delivery toward camera, BR near hog moving right to left. BL target, entry from right, shooter left is down. TL broom matches shooter left/right.'
export function cameras(direction) {
  return (
    [
      direction === 'Away' ? away : direction === 'Home' ? home : away + ' ' + home,
      'Ignore other sheets, clearing and rocks behind the hack or boards.',
    ].join(' ') + ' '
  )
}
export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b)
  if (!a.length) return null
  return Math.round(5 * (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)])) / 10
}
export function contradiction({ contact, resting }, hog) {
  if (contact !== 'none' || !Number.isFinite(hog)) return false
  return (
    (hog <= 12.2 && ['guard', 'hogged'].includes(resting)) || (hog >= 15 && resting === 'through_back')
  )
}
export function reconcileTiming(passes, result) {
  const back = passes.map((p) => p.back).filter((t) => t >= 1.5 && t <= 7)
  const hog = passes.map((p) => p.hog).filter((t) => t >= 5.5 && t <= 22)
  const warnings = []
  const inconsistent = (values, tolerance) =>
    values.length > 1 && Math.max(...values) - Math.min(...values) > tolerance
  if (inconsistent(back, 0.5)) warnings.push('Back-to-hog readings differ by over 0.5 s.')
  if (inconsistent(hog, 1)) warnings.push('Hog-to-hog readings differ by over 1 s.')
  if (
    passes.some(
      (p) => (p.back != null && !back.includes(p.back)) || (p.hog != null && !hog.includes(p.hog)),
    )
  )
    warnings.push('Excluded a reading outside the timing range.')
  let value = median(hog)
  if (contradiction(result, value) || result.resting === 'hogged') {
    if (value != null) warnings.push('The crossing time conflicts with the observed finish.')
    value = null
  }
  return { back: median(back), hog: value, timingWarnings: warnings, timingFlag: warnings.length > 0 }
}

// Rank gaps before spending a limited number of extra video calls.
export function gaps(e, rows) {
  const candidates = []
  const offer = (from, to, priority) => {
    const gap = to - from
    if (gap <= 0) return
    const mid = (to + from) / 2
    candidates.push({
      start: Math.max(e.start, Math.floor(mid - 60)),
      end: Math.min(e.end + 20, Math.ceil(mid + 75)),
      priority,
      gap,
    })
  }
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i],
      dt = b.at - a.at
    if (dt > 28 && a.color && a.color === b.color) offer(a.at, b.at, 0)
    else if (dt > 70) offer(a.at, b.at, 2)
  }
  const first = rows[0],
    last = rows.at(-1)
  if (!first || first.at - e.start > 25 || (first.color && first.color === e.hammer))
    offer(e.start, Math.min(first?.at ?? e.end, e.start + 100), 1)
  if (!last || e.end - last.at > 25 || (last.color && e.hammer && last.color !== e.hammer))
    offer(Math.max(last?.at ?? e.start, e.end - 100), e.end, 1)
  const chosen = []
  for (const c of candidates.sort((a, b) => a.priority - b.priority || b.gap - a.gap)) {
    if (!chosen.some((x) => x.start <= c.start + 10 && x.end >= c.end - 10)) chosen.push(c)
    if (chosen.length === 4) break
  }
  return chosen
}

// Pick the most informative eligible stationary views across the whole game.
export function snapshotIds(g) {
  const picks = []
  if (g.config.quality !== 'Standard') return new Set()
  const budget = g.config.ends >= 8 ? 6 : g.config.ends >= 5 ? 5 : 4
  for (const e of g.ends) {
    const rank = (s) =>
      (s.leverageIndex ??
        s.rock / 16 + ((s.before?.redStones || 0) + (s.before?.yellowStones || 0)) / 16) +
      (e.number >= g.config.ends - 1 ? 0.25 : 0) +
      (s.rock === 16 ? 0.15 : 0)
    const candidates = e.shots.filter(
      (s) => !s.provisional && s.rock >= 13 && s.at - g.config.start >= 8,
    )
    picks.push(
      ...candidates
        .map((s) => ({ seq: s.seq, rank: rank(s) }))
        .sort((a, b) => b.rank - a.rank)
        .slice(0, 2),
    )
  }
  return new Set(
    picks
      .sort((a, b) => b.rank - a.rank)
      .slice(0, budget)
      .map((c) => c.seq),
  )
}
