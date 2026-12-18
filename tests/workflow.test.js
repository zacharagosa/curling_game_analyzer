import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'curling-test-'))
const store = await import('../server/store.js')
const { client } = await import('../server/openai.js')
const { frames, probe, chapters } = await import('../server/media.js')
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
})
const rating = { rock: 1, grade: '75', confidence: 'High', why: 'test', min: null, max: null }
const card = { summary: 'test', strengths: 'test', improvements: 'test' }
function fake() {
  return async (name, schema, prompt, clip, exclude) => {
    const value = {
      scout: {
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
        category: 'Draw',
        before: null,
        after: null,
        shooter: 'test',
        clipped: false,
        confidence: 'Med',
        back: 3.5,
        hog: 13,
      },
      splits: { back: 3.4, hog: 13.2 },
      release: { back: 3.4, hog: null },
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
    if (name === 'execution') assert.ok(!prompt.includes('Draw'))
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
  assert.equal(game.ends[0].shots[0].disagreement, true)
  assert.equal(game.ends[0].shots[0].grade, 75)
  assert.equal(game.summary.confidence.Low, 1)
  await start(game, 'strategy', {}, fake)
  assert.equal(store.load(g.id).job.status, 'completed', store.load(g.id).job.message)
  assert.equal(store.load(g.id).game.strategy.unknown, true)
  assert.equal(store.load(g.id).game.strategy.cards[1].dqi, 75)
})
