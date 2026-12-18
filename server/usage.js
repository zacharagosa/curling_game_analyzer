// Count before sending, so failures, fallback models and retries consume the same allowance.
export function countRequest(stats, stage) {
  if (stats.limit != null && stats.calls >= stats.limit)
    throw Error('Request limit reached. Completed results have been saved.')
  stats.calls++
  if (stage && stats.stages) {
    stats.stages[stage] ??= { calls: 0, tokens: 0 }
    stats.stages[stage].calls++
  }
}

// API totals can omit interrupted calls. Billing also depends on media and caching.
export function recordUsage(stats, model, total, input, stage) {
  if (!Number.isSafeInteger(total)) return
  stats.tokens += total
  if (stats.stages?.[stage]) stats.stages[stage].tokens += total
  if (!Number.isSafeInteger(input) || input > total) return
  stats.byModel ??= []
  let entry = stats.byModel.find((row) => row.model === model)
  if (!entry) {
    entry = { model, input: 0, output: 0 }
    stats.byModel.push(entry)
  }
  entry.input += input
  entry.output += total - input
}
