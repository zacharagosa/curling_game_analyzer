import { list, saveJob, check, publish, load } from './store.js'
import { client } from './openai.js'
import { analyze, strategy } from './pipeline.js'
export let active = null
export function recover() {
  for (const { id, job } of list())
    if (job?.status === 'running')
      saveJob(id, { ...job, status: 'interrupted', message: 'Server restarted. Resume to continue.' })
}
export function idle() {
  check(!active, 'Wait for ' + active?.kind + ' to finish.', 409)
}
export function cancel(id) {
  check(active?.id === id, 'No active job here.', 409)
  active.control.abort()
}
export function start(g, kind, options = {}, makeClient = client) {
  idle()
  const control = new AbortController(),
    signal = control.signal
  const prior = kind === 'analysis' ? load(g.id).job : null
  const previous =
    prior?.kind === kind && ['failed', 'interrupted', 'cancelled'].includes(prior.status)
      ? prior
      : null
  const job = {
    kind,
    options,
    status: 'running',
    progress: 0,
    startedAt: Date.now(),
    elapsed: previous?.elapsed || 0,
    stage: 'Queued',
    message: 'Starting',
    log: previous?.log || [],
    stats: {
      calls: 0,
      hits: 0,
      tokens: 0,
      stages: {},
      ...previous?.stats,
      limit: options.requestLimit,
    },
  }
  active = { id: g.id, kind, control }
  const save = () => saveJob(g.id, job)
  const log = (m) => {
    job.log.push(new Date().toISOString().slice(11, 19) + ' ' + m)
    save()
  }
  function report(stage, message, progress) {
    signal.throwIfAborted()
    Object.assign(job, { stage, message, progress })
    log(stage + ' · ' + message)
  }
  if (kind !== 'strategy') {
    delete g.strategy
    publish(g)
  }
  save()
  const profile = options.modelProfile ?? g.config.modelProfile ?? 'classic'
  const ask = makeClient(g, signal, log, job.stats, profile)
  return (async () => {
    try {
      if (kind === 'strategy') await strategy(g, ask, report, job.stats, profile)
      else await analyze(g, ask, report, options)
      signal.throwIfAborted()
      Object.assign(job, {
        status: 'completed',
        progress: 1,
        message:
          g.filmReview && !g.summary.graded
            ? 'Review ready. Verify clip timings and rock numbers.'
            : 'Ready for review',
      })
    } catch (err) {
      job.status = signal.aborted ? 'cancelled' : 'failed'
      job.message = signal.aborted
        ? 'Cancelled. Completed calls are saved.'
        : String(err.message)
            .replaceAll(process.env.OPENAI_API_KEY || '___unused___', '[redacted]')
            .replaceAll(process.env.GEMINI_API_KEY || '___unused___', '[redacted]')
            .slice(0, 500)
      if (job.status === 'failed' && /^Gemini 402\b/.test(job.message)) {
        job.status = 'interrupted'
        job.message = 'Gemini prepaid credits depleted. Saved progress is available to resume.'
      }
      // Stop any sibling clip requests and pending rate-limit waits on failure.
      control.abort()
    } finally {
      job.elapsed += (Date.now() - job.startedAt) / 1000
      active = null
      log(job.message)
    }
  })()
}
