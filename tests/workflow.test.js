import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'curling-test-'))
const store = await import('../server/store.js')
const { client } = await import('../server/openai.js')
const { frames, probe, chapters, gameRanges } = await import('../server/media.js')
const { start, cancel, recover } = await import('../server/jobs.js')
const { median } = await import('../server/pipeline.js')
after(() => {
  store.db.close()
  rmSync(process.env.DATA_DIR, { recursive: true })
})
const email = 'test@example.org',
  password = store.random()
test('single-use email-bound invitation, password, session revocation', async () => {
  const code = store.invite(email)
  await assert.rejects(store.authenticate({ code, email: 'unknown@example.org', password }))
  const t = await store.authenticate({ email, password, code })
  assert.equal(store.session(t).email, email)
  await assert.rejects(store.authenticate({ email, password, code }))
  await assert.rejects(store.authenticate({ email, password: 'wrong' }))
  const t2 = await store.authenticate({ email, password })
  store.revoke(email)
  assert.equal(store.session(t), undefined)
  assert.equal(store.session(t2), undefined)
})
test('league wall-clock times do not mask the second draw chapter', () => {
  const description = [
    'Early draw, 6:15 PM: Gandhi vs. Perrotto',
    'Late draw, 8:30 PM: Aragosa vs. Riedell',
    'Jump to a draw:',
    '0:00 - Gandhi vs. Perrotto',
    '2:24:34 - Aragosa vs. Riedell',
  ].join('\n')
  assert.deepEqual(chapters(description, 17989), [
    { start: 0, name: 'Gandhi vs. Perrotto', end: 8674 },
    { start: 8674, name: 'Aragosa vs. Riedell', end: 17989 },
  ])
})
test('draw boundaries ignore missing end markers and keep original chapter ranges', () => {
  const description = [
    '0:00 - Team One vs. Team Two',
    '25:46 - End 2',
    '41:50 - Team One vs. Team Two · End 3',
    '1:53:26 - End 7',
    '2:24:24 - Team Three vs Team Four',
    '2:54:19 - End 3',
    '3:25:48 - End 5',
    '3:57:32 - End 7',
  ].join('\n')
  const markers = chapters(description, 17964)
  assert.deepEqual(gameRanges(markers, 17964), [
    { start: 0, name: 'Team One vs. Team Two', end: 8664 },
    { start: 8664, name: 'Team Three vs Team Four', end: 17964 },
  ])
  assert.equal(markers[0].end, 1546)
  assert.equal(markers[4].end, 10459)
  assert.deepEqual(gameRanges(chapters('0:00 Intro\n1:00 End 1\n15:00 End 2', 1800), 1800), [])
})
test('old draw-only chapters and single-match streams remain selectable', () => {
  const markers = chapters('0:00 First draw\n2:05:03 Second draw', 16350)
  assert.deepEqual(gameRanges(markers, 16350), markers)
  assert.deepEqual(gameRanges(chapters('00:15 A versus B\n22:00 End 2', 1800), 1800), [
    { start: 15, name: 'A versus B', end: 1800 },
  ])
})
test('chapters and split estimates', () => {
  assert.deepEqual(chapters('0:00 First draw\n 2:05:03 - Second draw', 16350), [
    { start: 0, name: 'First draw', end: 7503 },
    { start: 7503, end: 16350, name: 'Second draw' },
  ])
  assert.equal(median([3.33, 3.4, 9.9, null]), 3.4)
})
const config = {
  upload: 'fixture',
  quality: 'Standard',
  video: 'abcdefghijk',
  title: 'Test',
  start: 0,
  end: 60,
  ends: 1,
  sheet: 1,
  hammer: 'Red',
}
test('decode a real MP4 and cache a structured OpenAI request, without sending it', async (t) => {
  const path = store.movie(config.upload)
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:size=320x180:rate=10',
    '-t',
    '60',
    '-c:v',
    'mpeg4',
    path,
  ])
  assert.equal(await probe(path), 60)
  const clip = { start: 2, end: 10, fps: 2, crop: 'crop=iw/2:ih/2:0:0' }
  const list = await frames(path, clip)
  assert.equal(list.length, 16)
  const g = store.createGame(config, email)
  const { z } = await import('zod')
  const schema = z.object({ value: z.string() })
  process.env.OPENAI_API_KEY = 'test-only'
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const data = JSON.parse(body)
    assert.ok(data.text.format.strict)
    assert.equal(data.input[0].content.filter((c) => c.type === 'input_image').length, 16)
    if (data.text.format.name === 'shifted') {
      assert.equal(data.input[0].content[1].text, '8660.25s')
      assert.equal(data.model, 'gpt-6.3-astra')
    }
    return Response.json({
      usage: { total_tokens: 20 },
      output: [{ content: [{ type: 'output_text', text: '{"value":"test"}' }] }],
    })
  })
  const stats = { tokens: 0, calls: 0, hits: 0 }
  for (let i = 0; i < 2; i++) {
    const ask = client(g, new AbortController().signal, () => {}, stats)
    const res = await ask('test', schema, 'test', clip)
    assert.equal(res.data.value, 'test')
  }
  assert.deepEqual(stats, { tokens: 20, calls: 1, hits: 1 })
  // A trimmed file at t=2 must still be labelled t=8660 on the analysis clock.
  const shifted = {
    ...g,
    config: {
      ...g.config,
      source: 'mp4',
      video: null,
      modelProfile: 'neon-astra',
      mediaOffset: 8658,
    },
  }
  const ask = client(shifted, new AbortController().signal, () => {}, stats)
  await ask('shifted', schema, 'test', { ...clip, start: 8660, end: 8668 })
  assert.equal(stats.calls, 2)
})
const rating = { rock: 1, grade: '75', confidence: 'High', why: 'test', min: null, max: null }
const card = { summary: 'test', strengths: 'test', improvements: 'test' }
function fake() {
  return async (name, schema, prompt, clip, exclude) => {
    const value = {
      scout: {
        state: 'active_play',
        ends: [
          {
            start: 0,
            end: 60,
            direction: 'Away',
            observedHammer: 'Red',
            points: 0,
            source: 'unknown',
            conceded: null,
            note: '',
          },
        ],
      },
      detect: { throws: [{ at: 27, far: 40, color: 'Yellow', stick: true }] },
      broom: { called: 'Draw', callCategory: 'Draw', evidence: 'test', confidence: 'Med' },
      execution: {
        actual: 'Draw',
        deliveryStart: 22.5,
        category: 'Draw',
        before: null,
        after: null,
        shooter: 'test',
        deliveredTeam: 'Yellow',
        upright: true,
        contact: 'none',
        resting: 'in_house',
        clipped: false,
        confidence: 'Med',
        back: 3.5,
        hog: 13,
      },

      grade: { grades: [rating] },
      audit: { ...rating, grade: '50' },
      tie: rating,
      decision: {
        seq: 1,
        rating: 'Defensible',
        certainty: 'Med',
        objective: 'test',
        reason: 'test',
        miss: 'test',
        alternative: null,
      },
      takeaway: { Red: 'test', Yellow: 'test', chronology: 'test' },
      review: { overview: 'test', theme: 'test', caveat: 'test', Red: card, Yellow: card },
    }[name]
    if (name === 'execution') {
      assert.ok(!/Draw|Throwing team|entering|rock 1|Yellow/.test(prompt))
      assert.match(prompt, /BR target/)
    }
    if (name === 'decision') assert.ok(!prompt.includes('actual'))
    if (name === 'tie') assert.equal(exclude.length, 2)
    return { data: schema.parse(value), model: name }
  }
}
test('job lock, cancellation, recovery, standard audit, no scoreboard and separate strategy', async () => {
  const g = store.createGame(config, email)
  const done = start(g, 'analysis', {}, fake)
  assert.throws(() => start(g, 'analysis', {}, fake))
  cancel(g.id)
  await done
  assert.equal(store.load(g.id).job.status, 'cancelled')
  store.saveJob(g.id, { status: 'running' })
  recover()
  assert.equal(store.load(g.id).job.status, 'interrupted')
  await start(store.load(g.id).game, 'analysis', {}, fake)
  const { job, game } = store.load(g.id)
  assert.equal(job.status, 'completed', job.message)
  assert.equal(game.summary.score, null)
  assert.equal(game.ends[0].shots[0].deliveryStart, 22.5)
  assert.equal(game.ends[0].shots[0].time, '0:00:21')
  assert.equal(game.ends[0].shots[0].disagreement, true)
  assert.equal(game.ends[0].shots[0].grade, 75)
  assert.equal(game.summary.confidence.Low, 1)
  await start(game, 'strategy', {}, fake)
  assert.equal(store.load(g.id).job.status, 'completed', store.load(g.id).job.message)
  assert.equal(store.load(g.id).game.strategy.unknown, true)
  assert.equal(store.load(g.id).game.strategy.cards[1].dqi, 70)
})

test('overlapping Neon observations preserve order, checks and the prior delivery time', async (t) => {
  const prev = process.env.NEON_VIDEO_CONCURRENCY
  t.after(() => {
    if (prev == null) delete process.env.NEON_VIDEO_CONCURRENCY
    else process.env.NEON_VIDEO_CONCURRENCY = prev
  })
  const run = async (limit) => {
    process.env.NEON_VIDEO_CONCURRENCY = String(limit)
    const g = store.createGame(
      {
        ...config,
        source: 'youtube',
        modelProfile: 'neon-astra',
        end: 140,
      },
      email,
    )
    const base = fake()
    let active = 0,
      peak = 0
    const clips = []
    await start(g, 'analysis', {}, () => async (name, schema, prompt, clip, ...args) => {
      if (clip) clips.push([name, clip.start, clip.end])
      const result = await base(name, schema, prompt, clip, ...args)
      const data = result.data
      if (name === 'scout') data.ends[0].end = 140
      if (name === 'detect')
        data.throws = [27, 67, 107].map((at, i) => ({
          at,
          far: at + 13,
          color: i === 1 ? 'Red' : 'Yellow',
          stick: true,
        }))
      if (name === 'broom') {
        peak = Math.max(peak, ++active)
        if (clip.end === 27) await new Promise((resolve) => setTimeout(resolve, 15))
        active--
      }
      if (name === 'execution' && clip.start === 57) data.deliveredTeam = 'Red'
      if (name === 'grade') data.grades = [1, 2, 3].map((rock) => ({ ...rating, rock }))
      return result
    })
    const { game, job } = store.load(g.id)
    assert.equal(job.status, 'completed', job.message)
    assert.equal(peak, limit)
    assert.deepEqual(
      game.ends[0].shots.map((s) => s.at),
      [27, 67, 107],
    )
    return { ends: game.ends, clips: clips.sort() }
  }
  assert.deepEqual(await run(2), await run(1))
})

test('one failed clip aborts pending reads and preserves the cause for resume', async (t) => {
  const prev = process.env.NEON_VIDEO_CONCURRENCY
  t.after(() => {
    if (prev == null) delete process.env.NEON_VIDEO_CONCURRENCY
    else process.env.NEON_VIDEO_CONCURRENCY = prev
  })
  process.env.NEON_VIDEO_CONCURRENCY = '2'
  const g = store.createGame(
    { ...config, source: 'youtube', modelProfile: 'neon-astra', end: 800 },
    email,
  )
  let sent = 0,
    stopped = 0
  await start(g, 'analysis', {}, (_, signal) => async (name, ...args) => {
    if (name === 'scout') {
      const result = await fake()(name, ...args)
      result.data.ends[0].end = 800
      return result
    }
    assert.equal(name, 'detect')
    if (++sent === 2) throw Error('Missing clip')
    return new Promise((_, reject) =>
      signal.addEventListener('abort', () => {
        stopped++
        reject(signal.reason)
      }),
    )
  })
  const { job } = store.load(g.id)
  assert.equal(job.status, 'failed')
  assert.equal(job.message, 'Missing clip')
  assert.equal(sent, 2)
  assert.equal(stopped, 1)
})

const { time } = await import('../shared/curling.js')
const { verifiedEnds } = await import('../server/segments.js')
const quickConfig = {
  ...config,
  source: 'youtube',
  upload: undefined,
  start: 8674,
  end: 9574,
  quality: 'Quick',
}
const windowData = {
  scoreboardAtStart: 'RED 0 YELLOW 0 END 1',
  scoreboardAtEnd: 'RED 1 YELLOW 0 END 2',
  changes: [],
  limitations: '',
  deliveries: Array.from({ length: 16 }, (_, i) => ({
    at: time(8700 + 50 * i + (i % 3)),
    far: time(8713 + 50 * i + (i % 3)),
    end: 1,
    direction: 'Away',
    color: i % 2 ? 'Red' : 'Yellow',
    stick: false,
    called: 'Draw',
    actual: 'Draw',
    evidence: 'Broom on the T-line. Stone stopped on the button.',
    confidence: 'Med',
  })),
}
const review = {
  summary: 'Sample overview',
  caveat: 'Provisional',
  notes: [
    { section: 1, text: 'Check the opening.' },
    { section: 2, text: 'Out of range.' },
  ],
}
test('Quick requires a consistent end before assigning player grades', () => {
  const section = { ...windowData, start: quickConfig.start, end: quickConfig.end }
  const check = (s) => verifiedEnds([s], quickConfig)
  assert.equal(check(section)[0].detections.length, 16)
  for (const patch of [
    { far: '2:25:01' },
    { at: '0:00:01', far: '0:00:13' },
    { direction: 'Home' },
    { color: 'Red' },
    { end: null },
    { confidence: 'Low' },
    { called: 'Unknown' },
  ]) {
    const s = structuredClone(section)
    Object.assign(s.deliveries[0], patch)
    assert.equal(check(s).length, 0)
  }
  assert.equal(check({ ...section, deliveries: section.deliveries.slice(1) }).length, 0)
  assert.equal(verifiedEnds([section, section], quickConfig)[0].detections.length, 16)
})
test('Quick routes only the selected YouTube range to Gemini and only observations to OpenAI', async (t) => {
  const c = quickConfig
  const g = store.createGame(c, email)
  process.env.GEMINI_API_KEY = 'test-only'
  process.env.OPENAI_API_KEY = 'test-only'
  const providers = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const body = JSON.parse(opts.body)
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      assert.equal(opts.headers['x-goog-api-key'], 'test-only')
      const [video] = body.contents[0].parts
      assert.equal(video.fileData.fileUri, 'https://www.youtube.com/watch?v=' + c.video)
      assert.equal(video.videoMetadata.startOffset, '8674s')
      assert.equal(video.videoMetadata.endOffset, '9574s')
      providers.push('section')
      return Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify(windowData) }] } }],
        usageMetadata: { totalTokenCount: 100 },
      })
    }
    const name = body.text.format.name
    providers.push(name)
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(body.input[0].content.length, 1)
    assert.ok(!opts.body.includes('youtube.com'))
    const data =
      name === 'film_review'
        ? review
        : { grades: Array.from({ length: 16 }, (_, i) => ({ ...rating, rock: i + 1 })) }
    return Response.json({
      usage: { total_tokens: 25 },
      output: [{ content: [{ type: 'output_text', text: JSON.stringify(data) }] }],
    })
  })
  await start(g, 'analysis', { requestLimit: 3 })
  const { job, game } = store.load(g.id)
  assert.equal(job.status, 'completed', job.message)
  assert.equal(game.summary.graded, 16)
  assert.equal(game.ends[0].shots[0].at, 8700)
  assert.equal(game.ends[0].shots[0].grade, 75)
  assert.equal(job.stats.tokens, 150)
  assert.deepEqual(game.filmReview.notes, [{ at: 8674, text: 'Check the opening.' }])
  await start(game, 'analysis', { requestLimit: 3 })
  assert.equal(store.load(g.id).job.status, 'completed')
  assert.deepEqual(providers, ['section', 'film_review', 'grade'])
  const limited = store.createGame(c, email)
  await start(limited, 'analysis', { requestLimit: 1 })
  assert.match(store.load(limited.id).job.message, /Request limit reached/)
  await start(store.load(limited.id).game, 'analysis', { requestLimit: 1 })
  assert.equal(providers.length, 4)
})
test('Quick covers a full draw despite missing timestamps, with no fabricated result', async () => {
  const c = { ...quickConfig, ends: 8, end: 17989 }
  const g = store.createGame(c, email)
  const windows = []
  let reviews = 0
  await start(g, 'analysis', { requestLimit: 24 }, () => async (name, schema, prompt, clip) => {
    if (name === 'film_review') {
      reviews++
      return { data: schema.parse(review), model: 'offline' }
    }
    assert.equal(name, 'section')
    assert.ok(clip.start >= c.start && clip.end <= c.end)
    if (windows.length) assert.equal(windows.at(-1).end - clip.start, 30)
    windows.push(clip)
    return { data: schema.parse({ ...windowData, deliveries: [] }) }
  })
  const { game, job } = store.load(g.id)
  assert.equal(job.status, 'completed', job.message)
  assert.equal(windows[0].start, c.start)
  assert.equal(windows.at(-1).end, c.end)
  assert.ok(windows.length + reviews + c.ends <= 24)
  assert.equal(reviews, 1)
  assert.equal(game.summary.score, null)
  assert.equal(game.summary.total, 0)
  assert.equal(game.filmReview.summary, review.summary)
})
test('Quick grades a partial clip with a visible broom and leaves identity unknown', async () => {
  const g = store.createGame(quickConfig, email)
  const seen = []
  await start(g, 'analysis', { requestLimit: 3 }, () => async (name, schema, prompt) => {
    seen.push(name)
    const data =
      name === 'section'
        ? { ...windowData, deliveries: [{ ...windowData.deliveries[0], broom: 'Tap on red stone' }] }
        : name === 'film_review'
          ? review
          : { grades: [{ ...rating, at: 8700 }] }
    return { data: schema.parse(data), model: 'offline' }
  })
  const saved = store.load(g.id)
  assert.equal(saved.job.status, 'completed', saved.job.message)
  assert.deepEqual(seen, ['section', 'film_review', 'clip_grades'])
  const s = saved.game.ends[0].shots[0]
  assert.equal(s.provisional, true)
  assert.equal(s.role, null)
  assert.equal(s.grade, 75)
  assert.equal(s.confidence, 'Low')
})

test('Gemini rotates after capacity errors, retries once, honors the cap and caches success', async (t) => {
  const { z } = await import('zod')
  const { videoClient } = await import('../server/gemini.js')
  const g = store.createGame(quickConfig, email)
  const stats = { calls: 0, hits: 0, tokens: 0, limit: 3 }
  const controller = new AbortController()
  const attempts = []
  const watch = videoClient(g, controller.signal, () => {}, stats)
  const clip = { start: g.config.start, end: g.config.start + 15, fps: 0.5 }
  const args = ['trial', z.object({ seen: z.boolean() }), 'Observe', clip, 8192]
  t.mock.method(globalThis, 'fetch', async (url) => {
    attempts.push(url)
    if (attempts.length !== 3)
      return new Response('Temporarily busy', { status: 503, headers: { 'Retry-After': '1' } })
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"seen":true}' }] } }] })
  })
  await watch(...args)
  assert.notEqual(attempts[0], attempts[1])
  assert.equal(attempts[0], attempts[2])
  await watch(...args)
  assert.equal(stats.hits, 1)
  assert.equal(stats.calls, 3)
  const again = (owner, video = quickConfig.video) =>
    videoClient(store.createGame({ ...quickConfig, video }, owner), controller.signal, () => {}, stats)
  await again(email)(...args)
  assert.equal(stats.hits, 2)
  await assert.rejects(again('another@example.org')(...args), /Request limit reached/)
  await assert.rejects(again(email, 'Zyx98765432')(...args), /Request limit reached/)
  await assert.rejects(watch('different', ...args.slice(1)), /Request limit reached/)
  assert.equal(attempts.length, 3)
})

test('a Standard job publishes observations before grading and resumes completed ends without rereading video', async () => {
  const g = store.createGame(config, email)
  const model = fake()
  let graded = false
  await start(g, 'analysis', {}, () => async (name, ...args) => {
    if (name === 'grade') {
      const { game } = store.load(g.id)
      assert.equal(game.ends[0].shots.length, 1)
      assert.equal(game.ends[0].shots[0].status, 'observed')
      assert.equal(game.ends[0].shots[0].final, false)
      graded = true
    }
    if (name === 'audit') throw Error('test audit interruption')
    return model(name, ...args)
  })
  assert.equal(graded, true)
  assert.equal(store.load(g.id).job.status, 'failed')
  const calls = []
  await start(store.load(g.id).game, 'analysis', {}, () => async (name, ...args) => {
    calls.push(name)
    return model(name, ...args)
  })
  assert.deepEqual(calls, ['audit', 'tie'])
  assert.equal(store.load(g.id).job.status, 'completed')
})

test('Astra evaluates every quality level and keeps its independent audit and tie breaker distinct', async (t) => {
  const { z } = await import('zod')
  const schema = z.object({ rating: z.string() })
  const stats = { calls: 0, tokens: 0, hits: 0 }
  const trace = []
  process.env.OPENAI_API_KEY = 'test-only'
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const req = JSON.parse(body)
    trace.push(req.model)
    assert.equal(req.reasoning?.effort, 'medium')
    assert.equal(req.text.format.strict, true)
    assert.equal(req.temperature, undefined)
    return Response.json({
      output: [{ content: [{ type: 'output_text', text: '{"rating":"Good"}' }] }],
    })
  })
  const request = async (g, stage, skip = []) =>
    client(g, new AbortController().signal, () => {}, stats)(stage, schema, 'call', null, skip)
  for (const quality of ['Quick', 'Fast', 'Standard']) {
    const g = store.createGame(
      { ...quickConfig, modelProfile: 'neon-astra', quality, video: quality },
      email,
    )
    const { model } = await request(g, 'grade')
    assert.equal(model, 'gpt-6.3-astra')
    await request(store.load(g.id).game, 'grade')
    if (quality === 'Standard') {
      const audit = await request(g, 'audit', [model])
      await request(g, 'tie', [model, audit.model])
    }
  }
  assert.deepEqual(trace, [
    'gpt-6.3-astra',
    'gpt-6.3-astra',
    'gpt-6.3-astra',
    'gpt-6.2-astra',
    'gpt-6-astra',
  ])
  assert.equal(stats.hits, 3)
})
test('changing model profiles for a saved review keeps original observations and caches separate', async (t) => {
  const { z } = await import('zod')
  const g = store.createGame({ ...quickConfig, modelProfile: 'classic' }, email)
  const stats = { calls: 0, hits: 0, tokens: 0 }
  const signal = new AbortController().signal
  const clip = { start: g.config.start, end: g.config.start + 30, fps: 1 }
  const schema = z.object({ seen: z.boolean() })
  const requests = []
  process.env.GEMINI_API_KEY = 'test-only'
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const { generationConfig } = JSON.parse(body)
    if (url.includes('/gemini-4-neon:')) {
      assert.equal(generationConfig.thinkingConfig.thinkingLevel, 'MEDIUM')
      assert.equal(generationConfig.maxOutputTokens, 16384)
    } else {
      assert.equal(generationConfig.thinkingConfig, undefined)
      assert.equal(generationConfig.maxOutputTokens, 8192)
    }
    requests.push(url)
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"seen":true}' }] } }] })
  })
  for (const profile of [undefined, 'neon-astra', undefined, 'neon-astra']) {
    const ask = client(g, signal, () => {}, stats, profile)
    await ask('board', schema, 'Read the house', clip)
  }
  assert.equal(requests.length, 2)
  assert.notEqual(requests[0], requests[1])
  assert.match(requests[1], /gemini-4-neon/)
  assert.equal(stats.hits, 2)
  assert.equal(store.load(g.id).game.config.modelProfile, 'classic')
})

test('a missed draw does not trigger another broom read or dedicated timing requests', async () => {
  const observed = []
  const g = store.createGame(config, email)
  const model = fake()
  await start(g, 'analysis', {}, () => async (name, schema, prompt, clip, ...rest) => {
    const response = await model(name, schema, prompt, clip, ...rest)
    if (name === 'execution') {
      observed.push(name)
      assert.equal(clip.fps, 1)
      response.data.actual = 'guard instead of draw'
      response.data.category = 'Guard'
      response.data.before = { lying: 'Red', count: 2, guarded: true }
    }
    if (name === 'broom') {
      observed.push(name)
      assert.match(prompt, /"lying":"Red","count":2/)
      assert.doesNotMatch(prompt, /guard instead of draw/)
    }
    return response
  })
  const { job } = store.load(g.id)
  assert.equal(job.status, 'completed', job.message)
  assert.deepEqual(observed, ['execution', 'broom'])
})
