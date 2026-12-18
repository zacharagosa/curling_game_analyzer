// Count before sending, so failures, fallback models and retries consume the same allowance.
export function countRequest(stats) {
  if (stats.limit != null && stats.calls >= stats.limit)
    throw Error('Request limit reached. Completed results have been saved.')
  stats.calls++
}

// API totals can omit interrupted calls. Billing also depends on media and caching.
export function recordUsage(stats, model, total, input) {
  if (!Number.isSafeInteger(total)) return
  stats.tokens += total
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
