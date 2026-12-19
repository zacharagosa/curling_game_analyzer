import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { broadcast } from './broadcast.js'
const data = mkdtempSync(join(tmpdir(), 'endwise-vision-'))
process.env.DATA_DIR = data
const { db, invite, random } = await import('../server/store.js')
const admin = 'admin@example.org'
const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    PORT: '0',
    APP_ORIGIN: '',
    HOST: '127.0.0.1',
    OPENAI_API_KEY: '',
    GEMINI_API_KEY: '',
    YOUTUBE_API_KEY: '',
    RENDER_EXTERNAL_HOSTNAME: '',
    SECURE_COOKIE: '',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser, page
const tab = !!process.env.TEST_REGION_CAPTURE
try {
  const [output] = await once(server.stdout, 'data')
  const base = 'http://127.0.0.1:' + String(output).trim().split(' ').at(-1)
  const mp4 = join(data, 'club.mp4')
  broadcast(mp4)
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: tab ? ['--auto-accept-this-tab-capture'] : [],
  })
  page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(15000)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  await page.route('https://www.youtube.com/**', (r) => r.abort())
  await page.route('**/fixture.mp4', (r) => r.fulfill({ path: mp4, contentType: 'video/mp4' }))
  await page.goto(base + '/?scan=kagGYGfaphk&from=0&to=1546&sheet=4')
  const post = (data) =>
    page.request.post(base + '/api/overhead', { data, headers: { 'X-Endwise': '1' } })
  assert.equal((await post({})).status(), 401)
  await button('Activate account').click()
  await page.fill('[name=email]', admin)
  await page.fill('[name=code]', invite(admin, true))
  await page.fill('[name=password]', random())
  await page.locator('.primary').click()
  await page.locator('.scan-start').waitFor()
  assert.match(await page.locator('.scan-start input').first().inputValue(), /kagGYGfaphk$/)
  assert.equal(await page.getByLabel('Stop', { exact: true }).inputValue(), '0:25:46')
  assert.equal(await page.locator('.scan-player').count(), 0)
  await page.locator('.scan-start input').first().fill('https://youtu.be/abcdefghijk')
  if (tab) {
    // Mock the player and its clock, but use Chromium's real tab capture and cropTo.
    await page.evaluate(() => {
      window.YT = {
        Player: class {
          constructor(el, { events }) {
            const v = (this.v = document.createElement('video'))
            v.muted = true
            v.src = '/fixture.mp4'
            el.replaceWith(v)
            v.onloadedmetadata = () => events.onReady()
            v.onended = () => events.onStateChange({ data: 0 })
          }
          seekTo(t) {
            this.v.currentTime = t
          }
          getCurrentTime() {
            return this.v.currentTime
          }
          getDuration() {
            return this.v.duration
          }
          getPlayerState() {
            return this.v.paused ? 2 : 1
          }
          destroy() {
            this.v.remove()
          }
          setPlaybackRate(r) {
            this.v.playbackRate = r
          }
          playVideo() {
            this.v.play()
          }
        },
      }
    })
    await button('Load player').click()
    await button('Share tab & scan').click()
    await page
      .locator('.scan-preview')
      .getByText(/Empty house/)
      .waitFor()
    await page.locator('.scan-player video').evaluate((v) => v.play())
  } else {
    await page.locator('.scan-start input[type=file]').first().setInputFiles(mp4)
    await button('Start scan').click()
  }
  await page.locator('.scan-list button').waitFor()
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: join(process.env.SCREENSHOTS, 'scan.png') })
  await page.locator('.shot-editor').waitFor()
  assert.equal(await page.locator('.scan-list button').count(), 1)
  await page.getByLabel('Scan rock').selectOption('15')
  await page.getByLabel('Intended shot').selectOption('Draw to button')
  await page.getByText('100% preview').waitFor()
  await page.getByText('I checked both boards', { exact: false }).click()
  await page.getByText('Final board · count this end').click()
  const download = page.waitForEvent('download')
  await button('Download draft').click()
  const report = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  assert.equal(report.scan.detections.length, 1)
  assert.ok(report.scan.sampledSeconds >= 6)
  assert.ok(report.scan.iceSeconds >= 6)
  assert.ok(!report.scan.detections[0].call)
  assert.equal(report.rows[0].call, 'Draw to button')
  await page.getByLabel('Scan game title').fill('Test draw')
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: join(process.env.SCREENSHOTS, 'review-scan.png') })
  await button('Save new game').click()
  await page.getByRole('heading', { name: 'Test draw' }).waitFor()
  await button('Overhead scan').click()
  await page.getByLabel('Try a saved shot').selectOption('1')
  assert.equal(await page.getByLabel('First end').inputValue(), '1')
  assert.match(
    await page.locator('.scan-start select').first().innerText(),
    /E1 · R15 · Red · Draw to button/,
  )
  await page.keyboard.press('Escape')
  const row = db.prepare('SELECT body,job FROM games').get()
  assert.equal(row.job, null)
  const game = JSON.parse(row.body)
  assert.deepEqual(game.summary.score, [1, 0])
  assert.equal(game.ends[0].shots[0].grade, 100)
  assert.equal(game.ends[0].shots[0].role, 'Skip')
  const draft = {
    ...game.config,
    rows: [{ ...game.ends[0].shots[0].overhead, call: null, grade: 100, points: 8 }],
  }
  const saved = await post(draft)
  assert.equal(saved.status(), 200)
  const second = JSON.parse(
    db.prepare('SELECT body FROM games WHERE id=?').get((await saved.json()).id).body,
  )
  assert.equal(second.ends[0].shots[0].grade, null)
  assert.equal(second.ends[0].points, 1)
  draft.rows[0].checked = false
  assert.equal((await post(draft)).status(), 400)
  assert.deepEqual(errors, [])
  console.log(tab ? 'Region capture passed' : 'Local scan passed')
} catch (err) {
  if (page) console.error((await page.locator('body').innerText()).slice(-1100))
  throw err
} finally {
  await browser?.close()
  server.kill()
  db.close()
  rmSync(data, { recursive: true })
}
