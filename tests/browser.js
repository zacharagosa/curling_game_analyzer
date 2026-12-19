import { chromium } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { fixture } from './fixture.js'
const data = mkdtempSync(join(tmpdir(), 'endwise-browser-'))
process.env.DATA_DIR = data
const { db, invite, createGame, publish, random, movie, revoke, saveJob } =
  await import('../server/store.js')
const game = fixture()
const admin = 'admin@example.org',
  member = 'guest@example.org',
  password = random()
const g = createGame({ ...game.config, title: game.title }, admin)
g.ends = game.ends
publish(g)
writeFileSync(movie(g.config.upload), 'fake movie bytes')
const server = spawn(process.execPath, ['--import', './tests/providers.js', 'server/index.js'], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    PORT: '0',
    APP_ORIGIN: '',
    HOST: '127.0.0.1',
    OPENAI_API_KEY: 'test-only',
    GEMINI_API_KEY: 'test-only',
    YOUTUBE_API_KEY: 'test-only',
    RENDER_EXTERNAL_HOSTNAME: '',
    SECURE_COOKIE: '',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const [output] = await once(server.stdout, 'data')
  const base = 'http://127.0.0.1:' + String(output).trim().split(' ').at(-1)
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const errors = []
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('https://www.youtube.com/**', (route) => route.abort())
  await page.goto(base)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const api = async (path, opts) => page.request.fetch(base + '/api/' + path, opts)
  const headers = { 'X-Endwise': '1' }
  const url = 'games/' + g.id
  for (const path of ['games', 'members', url, url + '/movie', url + '/json', url + '/csv'])
    assert.equal((await api(path)).status(), 401)
  await button('Activate account').click()
  await page.fill('[name="email"]', admin)
  await page.fill('[name="code"]', invite(admin, true))
  await page.fill('[name="password"]', password)
  await page.locator('.primary').click()
  await page.getByText('Wednesday League', { exact: true }).first().waitFor()

  await page.locator('.fallback').waitFor()
  const shot = page.locator('.shot[aria-current=true]')
  assert.equal(await shot.getAttribute('data-seq'), '1')
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: join(process.env.SCREENSHOTS, 'review.png') })
  await page.keyboard.press('j')
  assert.equal(await shot.getAttribute('data-seq'), '2')
  await button('Go to end 2 rock 12').click()
  assert.equal(await shot.getAttribute('data-seq'), '28')
  await button('Swings').click()
  await page.locator('.shot').first().click()
  await button('Players').click()
  assert.equal(await page.locator('.sidebar table').count(), 2)
  await page.goto(base + '/?game=' + g.id + '&strategy=2.2')
  await page.getByRole('heading', { name: 'Team focus' }).waitFor()
  assert.equal(await page.getByLabel('Strategy rock').inputValue(), '18')
  assert.equal(await button('Yellow strategy').getAttribute('aria-pressed'), 'true')
  await page.getByText('What if the score changed?').click()
  await page.getByLabel('Ends left').selectOption('1')
  await page.locator('.score-lab').getByText('Score 2 to tie, 3 to win').waitFor()
  await button('Reset to game').click()
  assert.equal(await page.getByLabel('Ends left').inputValue(), '3')
  await button('Red strategy').click()
  assert.equal(await button('Red strategy').getAttribute('aria-pressed'), 'true')
  await button('Next coaching point').click()
  await page.locator('.takeaway').getByText('Repeat the setup for two').waitFor()
  await page.getByText('Coaching sources & assumptions').click()
  assert.equal(await page.locator('.strategy-sources a').count(), 4)
  await button('Shots').click()
  await button('25%').click()
  const download = page.waitForEvent('download')
  await button('Export CSV').click()
  assert.match(readFileSync(await (await download).path(), 'utf8'), /"Mostly missed","25"/)
  await button('Fix end').click()
  await page.selectOption('dialog select[aria-label=End]', '1')
  await page.selectOption('[name=points]', '3')
  await button('Save corrections').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.equal((await (await api(url + '/json')).json()).ends[1].entering[0], 3)
  await button('Analyze game').click()
  await page.locator('[placeholder="Paste a YouTube link"]').fill('https://youtu.be/abcdefghijk')
  await page.keyboard.press('Enter')
  await page.getByText(/No public YouTube video found/).waitFor()
  const stream = 'https://www.youtube.com/watch?v=kagGYGfaphk'
  const pick = (name) => page.locator('.video-ranges button').filter({ hasText: name })
  const rangeCheck = async (from, to, endLabel = 'End') => {
    assert.equal(await page.getByLabel('Start', { exact: true }).inputValue(), from)
    assert.equal(await page.getByLabel(endLabel, { exact: true }).inputValue(), to)
  }
  await page.getByPlaceholder('Paste a YouTube link').fill(stream)
  await button('Inspect').click()
  await pick('Spengler').waitFor()
  assert.equal(await page.locator('.video-ranges button').count(), 2)
  assert.equal(await pick('Spengler').getAttribute('aria-pressed'), 'true')
  await rangeCheck('0:00:00', '2:24:24')
  assert.equal(await page.getByLabel('Sheet', { exact: true }).inputValue(), '4')
  await pick('Mackintosh').click()
  await rangeCheck('2:24:24', '4:59:24')
  assert.equal(await page.locator('input[name=title]').inputValue(), 'Mackintosh vs. Dicke')
  if (process.env.SCREENSHOTS)
    await page.screenshot({path:join(process.env.SCREENSHOTS,'game-ranges.png')})
  await page.locator('.video-ranges select').selectOption('10459')
  await rangeCheck('2:54:19', '3:10:32')
  assert.equal(await pick('Mackintosh').getAttribute('aria-pressed'), 'false')
  await page.locator('input[name=title]').fill('Custom title')
  await pick('Spengler').click()
  await rangeCheck('0:00:00', '2:24:24')
  assert.equal(await page.locator('input[name=title]').inputValue(), 'Custom title')
  await page.keyboard.press('Escape')
  await button('Overhead scan').click()
  await page.getByPlaceholder('Paste a YouTube link').fill(stream + '&t=11312s')
  await button('Inspect').click()
  await pick('Mackintosh').waitFor()
  assert.equal(await pick('Mackintosh').getAttribute('aria-pressed'), 'true')
  await rangeCheck('2:24:24', '4:59:24', 'Stop')
  await page.locator('.video-ranges select').selectOption('10459')
  assert.equal(await page.getByLabel('First end').inputValue(), '3')
  await pick('Spengler').click()
  await rangeCheck('0:00:00', '2:24:24', 'Stop')
  assert.equal(await page.getByLabel('First end').inputValue(), '1')
  await page.keyboard.press('Escape')
  await button('Analyze game').click()
  await button('Upload MP4').click()
  await button('Astra').click()
  await page.getByText(/GPT-6.3 Astra reviews silent frames/).waitFor()
  await page.getByText(/Choose an MP4/).waitFor()
  assert.ok(await button('Start analysis').isDisabled())
  await button('YouTube link').click()
  await button('Classic').click()
  assert.equal(await button('Classic').getAttribute('aria-pressed'), 'true')
  await button('Neon + Astra').click()
  await page.getByText(/Gemini 4 Neon reads/).waitFor()
  await page.getByPlaceholder('Paste a YouTube link').fill('https://youtu.be/12345678901?t=11312')
  await button('Inspect').click()
  await button('2:24:34 Second draw').click()
  const createResponse = page.waitForResponse(
    (r) => r.url() === base + '/api/games' && r.request().method() === 'POST',
  )
  await button('Start analysis').click()
  const created = await createResponse
  assert.equal(created.status(), 200)
  const saved = 'games/' + (await created.json()).id
  await page.getByText('Second draw', { exact: true }).first().waitFor()
  await button('Strategy').click()
  await page.getByText('Mixed timing evidence').waitFor()
  await button('Shots').click()
  const savedReview = await (await api(saved)).json()
  assert.equal(savedReview.job.status, 'completed')
  assert.equal(savedReview.job.stats.calls, 2)
  assert.equal(savedReview.job.stats.limit, 24)
  assert.deepEqual(
    savedReview.job.stats.byModel.map((m) => [m.input, m.output]),
    [
      [80, 20],
      [25, 5],
    ],
  )
  assert.equal(savedReview.game.title, 'Second draw')
  const submitted = savedReview.game.config
  assert.equal(submitted.start, 8674)
  assert.equal(submitted.end, 9274)
  assert.equal(submitted.quality, 'Quick')
  assert.equal(submitted.modelProfile, 'neon-astra')
  assert.deepEqual(
    savedReview.job.stats.byModel.map((m) => m.model),
    ['gemini-4-neon', 'gpt-6.3-astra'],
  )
  assert.equal(
    (
      await api('games', {
        method: 'POST',
        headers,
        data: { ...submitted, modelProfile: 'unsupported' },
      })
    ).status(),
    400,
  )
  assert.equal(submitted.source, 'youtube')
  assert.equal(submitted.upload, undefined)
  assert.equal((await api(saved + '/movie')).status(), 404)
  assert.equal(
    await page.locator('.film-note a').first().getAttribute('href'),
    'https://www.youtube.com/watch?v=12345678901&t=8674s',
  )
  assert.equal(await button('Export CSV').count(), 0)
  await button('Add shot').click()
  await page.selectOption('[name=rock]', '1')
  await page.selectOption('[name=color]', 'Red')
  await page.fill('[name=at]', '2:26:30')
  await page.selectOption('[name=grade]', '75')
  await page.fill('[name=called]', 'Draw')
  await page.fill('[name=actual]', 'Top four')
  await button('Save delivery').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.locator('.shot').first().waitFor()
  const manual = await (await api(saved + '/json')).json()
  assert.equal(manual.summary.assigned, 1)
  assert.equal(manual.ends[0].shots[0].player, 'Red Lead')
  assert.equal((await api(saved, { method: 'DELETE', headers })).status(), 200)
  await button('Refresh').click()
  await page.locator('.shot').first().waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[type=file]').setInputFiles({
    name: 'review.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(game)),
  })
  await page.getByText(/View only/).waitFor()
  assert.equal(await button('Mark reviewed').count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: join(process.env.SCREENSHOTS, 'mobile.png'), fullPage: true })
  await button('Close file').click()
  await page.locator('[type=file]').setInputFiles({
    name: 'source.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'End,Rock #,Team,Called Shot,Actual Shot,Score (%),Confidence,Clip Time,Clip URL,Call Verdict,Call Reasoning\n1,1,RED,Draw,Guard,25,Low,0:01:00,https://youtu.be/abcdefghijk?t=60,Good,Useful cover',
    ),
  })
  await page.getByText(/Local CSV/).waitFor()
  page.once('dialog', (d) => d.accept('Imported test recording'))
  await button('Save to library').click()
  await page.getByRole('heading', { name: 'Imported test recording' }).waitFor()
  const sharedLink = page.url()
  assert.ok(new URL(sharedLink).searchParams.get('game'))
  await page.goto(base + '/?game=' + g.id)
  await page.getByRole('heading', { name: 'Wednesday League' }).waitFor()
  await page.goto(sharedLink)
  await page.getByRole('heading', { name: 'Imported test recording' }).waitFor()
  await button('Strategy').click()
  await page.locator('article').first().waitFor()
  await page.getByText('Advanced review', { exact: true }).click()
  await button('Astra').click()
  assert.equal(await button('Astra').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('article').count(), 1)
  await page.getByLabel('Decision team').selectOption('Yellow')
  await page.getByText('No decisions match these filters.').waitFor()
  await page.getByLabel('Decision team').selectOption('Red')
  await page.getByLabel('Decision type').selectOption('low')
  await page.locator('article button').first().click()
  await page.getByText('Team grades & call breakdown').click()
  assert.equal((await page.locator('.strategy-cards table').count()) >= 2, true)
  await page.locator('summary').filter({ hasText: 'Team metrics & call mix' }).first().click()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await button('Shots').click()
  await page.getByText('Check or correct splits').click()
  await page.fill('input[name=hog]', '13.5')
  await page.check('input[name=flag]')
  await button('Save splits').click()
  await page.getByText('Check splits', { exact: true }).click()
  assert.equal(await page.locator('.shot').count(), 1)
  await page.getByRole('button', { name: 'Hits 0' }).click()
  assert.equal(await page.locator('.shot').count(), 0)
  await button('Clear filters').click()
  assert.equal(await page.locator('.shot').count(), 1)
  // Simulate the iframe clock and prove that slow playback uses media time.
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
    window.YT={Player: class {
      constructor(el,options){
        window.videoClock=0
        queueMicrotask(()=>options.events.onReady())
      }
      getCurrentTime(){return window.videoClock}
      setPlaybackRate(rate){window.rate=rate}
      seekTo(at){window.videoClock=at}
      destroy(){}
    }}
    window.onYouTubeIframeAPIReady()
  `,
    }),
  )
  await page.reload()
  await page.waitForFunction(() => window.videoClock === 59)
  assert.match(await page.locator('.controls a').getAttribute('href'), /t=59s$/)
  await page.keyboard.press('Shift+ArrowLeft')
  assert.equal(await page.evaluate(() => window.videoClock), 58)
  await button('Set start here').click()
  await page.reload()
  await page.waitForFunction(() => window.videoClock === 58)
  await button('Reset start').click()
  await page.waitForFunction(() => window.videoClock === 59)
  await page.getByLabel('Start at', { exact: true }).selectOption('Broom')
  await page.waitForFunction(() => window.videoClock === 35)
  await page.keyboard.press('d')
  assert.equal(await page.evaluate(() => window.videoClock), 59)
  await page.getByLabel('Start at', { exact: true }).selectOption('Delivery')
  await page.selectOption('[aria-label="Playback speed"]', '0.5')
  await page.waitForFunction(() => window.rate === 0.5)
  await page.getByText('Measure splits from video').click()
  for (const [label, at] of [
    ['Back line', 56.6],
    ['Near hog', 60],
    ['Far hog', 72.2],
  ]) {
    await page.evaluate((value) => {
      window.videoClock = value
    }, at)
    await button(label).click()
  }
  await button('Apply timing').click()
  await page.getByText('Check or correct splits').click()
  await page.locator('.details').getByText('12.2s', { exact: true }).waitFor()
  await page.locator('.details').getByText('3.4s', { exact: true }).waitFor()
  await page.keyboard.press('b')
  assert.equal(await page.evaluate(() => window.videoClock), 35)
  await page.keyboard.press('h')
  assert.equal(await page.evaluate(() => window.videoClock), 74)
  // No video URL is needed. Use real local media with fake, OpenAI-only responses.
  const mp4 = join(data, 'sheet-two.mp4')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=blue:size=320x180:rate=3',
    '-t',
    '60',
    '-pix_fmt',
    'yuv420p',
    '-c:v',
    'libx264',
    '-threads',
    '1',
    mp4,
  ])
  await button('Analyze game').click()
  await button('Upload MP4').click()
  await button('Astra').click()
  await page.fill('dialog [name=title]', 'Private MP4')
  await page.locator('dialog input[type=file]').setInputFiles(mp4)
  assert.equal(await page.locator('dialog input[placeholder="Paste a YouTube link"]').count(), 0)
  await button('Start analysis').click()
  await page.getByRole('heading', { name: 'Private MP4' }).waitFor()
  await page.locator('.job.completed').waitFor({ timeout: 45000 })
  await page.locator('.player video').waitFor()
  const videoId = new URL(page.url()).searchParams.get('game')
  const fresh = await (await api('games/' + videoId)).json()
  assert.equal(fresh.game.config.video, null)
  assert.equal(fresh.game.summary.graded, 1)
  assert.equal(fresh.game.ends[0].shots[0].time, '0:00:21')
  assert.deepEqual(
    fresh.job.stats.byModel.map((x) => x.model),
    ['gpt-6.3-astra'],
  )
  assert.ok(!fresh.job.stats.stages.splits && !fresh.job.stats.stages.release)
  assert.equal(await page.locator('.player a[href*=youtube], .player iframe').count(), 0)
  await page.waitForFunction(() => Math.abs(document.querySelector('video').currentTime - 21) < 0.1)
  const stalled = createGame(
    {
      ...game.config,
      upload: undefined,
      source: 'youtube',
      title: 'Paused second draw',
      start: 8658,
      end: 9718,
      modelProfile: 'neon-astra',
    },
    admin,
  )
  stalled.ends = [
    {
      number: 1,
      direction: 'Away',
      start: 8658,
      end: 8718,
      shots: [
        {
          ...game.ends[0].shots[0],
          status: 'graded',
          at: 8685,
          deliveryStart: 8680,
          callConfirmed: true,
        },
      ],
    },
  ]
  stalled.scout = [{ number: 1, start: 8658, end: 8718 }]
  publish(stalled)
  saveJob(stalled.id, {
    status: 'interrupted',
    kind: 'analysis',
    options: {},
    progress: 0.2,
    stats: { calls: 50, hits: 0, tokens: 1500 },
    log: [],
    message: 'Paused',
  })
  await page.goto(base + '/?game=' + stalled.id)
  await button('Continue with MP4').click()
  await page.locator('dialog input[type=file]').setInputFiles(mp4)
  await button('Attach recording').click()
  await page.getByText(/MP4 must cover all detected ends/).waitFor()
  await page.getByLabel('MP4 time').fill('0:00:00')
  await button('Attach recording').click()
  await page
    .getByText(/MP4 attached/)
    .first()
    .waitFor()
  await page.waitForFunction(
    () => Math.abs(document.querySelector('video')?.currentTime - 21) < 0.1,
  )
  const linked = await (await api('games/' + stalled.id)).json()
  assert.equal(linked.game.config.source, 'mp4')
  assert.equal(linked.game.config.video, null)
  assert.equal(linked.job.status, 'interrupted')
  assert.equal(linked.game.config.mediaOffset, 8658)
  assert.equal(linked.game.ends[0].shots[0].at, 8685)
  assert.match(linked.game.ends[0].shots[0].url, /movie#t=21$/)
  await button('Resume').click()
  await page.locator('.job.completed').waitFor()
  assert.equal((await (await api('games/' + stalled.id)).json()).job.stats.calls, 50)
  await button('Members').click()
  await page.locator('[name=email]').fill(member)
  await button('Invite').click()
  const code = await page.locator('code').innerText()
  await page.keyboard.press('Escape')
  await button('Sign out').click()
  await button('Sign in').waitFor()
  assert.equal((await api('games')).status(), 401)
  const post = (path, body) => api(path, { method: 'POST', headers, data: body })
  assert.equal((await post('login', { email: member, password, code })).status(), 200)
  assert.equal((await api('members')).status(), 403)
  assert.equal((await api(url, { headers, method: 'DELETE' })).status(), 403)
  assert.equal((await api(url + '/movie', { headers: { Range: 'bytes=0-5' } })).status(), 206)
  assert.equal((await api('uploads', { method: 'POST', data: { size: 100 } })).status(), 403)
  const { id } = await (await post('uploads', { size: 100 })).json()
  const put = async (offset) =>
    api('uploads/' + id + '?offset=' + offset, { method: 'PUT', headers, data: Buffer.alloc(50) })
  assert.equal((await put(0)).status(), 200)
  assert.equal((await put(0)).status(), 409)
  assert.equal((await put(50)).status(), 200)
  revoke(member)
  assert.equal((await api(url + '/movie')).status(), 401)
  assert.deepEqual(errors, [])
  console.log('Browser and HTTP checks passed')
} finally {
  await browser?.close()
  server.kill()
  db.close()
  rmSync(data, { recursive: true })
}
