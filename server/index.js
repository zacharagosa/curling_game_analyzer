import { modelProfiles, defaultProfile } from '../shared/models.js'
import { draftSchema, validateDraft } from '../shared/scanDraft.js'
import { scanEnds } from '../shared/overhead.js'
import { readShots } from '../shared/import.js'
import http from 'node:http'
import { createReadStream, statSync, appendFileSync, rmSync } from 'node:fs'
import { extname, join } from 'node:path'
import { z } from 'zod'
import {
  db,
  invite,
  session,
  digest,
  authenticate,
  normalize,
  revoke,
  check,
  list,
  load,
  movie,
  startUpload,
  cleanup,
  createGame,
  publish,
  saveJob,
} from './store.js'
import { inspect, probe } from './media.js'
import { start, cancel, idle, recover, active } from './jobs.js'
import { teams, videoId, quickLimit, slotTeam } from '../shared/curling.js'

const prod = process.env.NODE_ENV === 'production'
const secure = prod || process.env.SECURE_COOKIE === '1'
const maxBytes = (+process.env.MAX_UPLOAD_GB || 12) * 1024 ** 3
const maxClub = (+process.env.STORAGE_GB || 40) * 1024 ** 3
const origin =
  process.env.APP_ORIGIN ||
  (process.env.RENDER_EXTERNAL_HOSTNAME ? 'https://' + process.env.RENDER_EXTERNAL_HOSTNAME : null)
if (prod && !origin) throw Error('Set APP_ORIGIN to the public HTTPS origin.')
if (prod && (!origin.startsWith('https://') || new URL(origin).origin !== origin))
  throw Error('APP_ORIGIN must be an HTTPS origin without a path or trailing slash.')
const team = z.enum(teams)
const modelProfile = z.enum(modelProfiles)
const cfg = z.object({
  modelProfile: modelProfile.optional(),
  video: z.string().transform(videoId).nullish(),
  source: z.enum(['youtube', 'mp4']).default('mp4'),
  upload: z.uuid().optional(),
  title: z.string().max(150),
  red: z.string().max(80),
  yellow: z.string().max(80),
  sheet: z.int().min(1).max(99),
  ends: z.int().min(1).max(12),
  start: z.int().min(0),
  end: z.int().positive().nullable(),
  hammer: team.nullable(),
  quality: z.enum(['Quick', 'Fast', 'Standard']),
  date: z.string().max(40).optional(),
})
async function recording(upload, email) {
  const u = db.prepare('SELECT * FROM uploads WHERE id=? AND owner=?').get(upload, email)
  check(
    u && statSync(movie(u.id), { throwIfNoEntry: false })?.size === u.size,
    'Upload the complete MP4 first.',
  )
  return probe(movie(u.id))
}
const limits = new Map()
function limit(name, n) {
  let a = limits.get(name)
  if (!a || a.until < Date.now()) {
    a = { count: 0, until: Date.now() + 600000 }
    limits.set(name, a)
  }
  check(++a.count <= n, 'Too many attempts. Try again in ten minutes.', 429)
}
async function body(req, max = 65536) {
  const parts = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    check(total <= max, 'Request too large.', 413)
    parts.push(chunk)
  }
  return Buffer.concat(parts)
}
function sendFile(res, file, range) {
  const size = statSync(file, { throwIfNoEntry: false })?.size
  check(size != null, 'File not found.', 404)
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.woff2': 'font/woff2',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.mp4': 'video/mp4',
  }
  const type = types[extname(file)]
  check(type, 'Not found.', 404)
  res.setHeader('Content-Type', type)
  let start = 0,
    end = size - 1
  if (range) {
    const m = range.match(/^bytes=(\d+)-(\d*)$/)
    check(m, 'Invalid range.', 416)
    start = Number(m[1])
    end = m[2] ? Math.min(+m[2], end) : end
    check(start <= end, 'Invalid range.', 416)
    res.statusCode = 206
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  }
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Content-Length', end - start + 1)
  createReadStream(file, { start, end })
    .on('error', () => res.destroy())
    .pipe(res)
}
const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; frame-ancestors 'none'; script-src 'self' https://www.youtube.com; style-src 'self' 'unsafe-inline'; frame-src https://www.youtube.com https://www.youtube-nocookie.com; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'",
  )
  const send = (v) => res.end(JSON.stringify(v ?? {}))
  try {
    const url = new URL(req.url, 'http://localhost'),
      p = url.pathname,
      method = req.method,
      post = method === 'POST'
    if (method === 'GET' && p === '/healthz') return send({ ok: true })
    if (method === 'GET' && /^\/(?:assets\/[\w.-]+|rink\.webp|stone\.svg|index\.html)?$/.test(p))
      return sendFile(res, join('dist', p === '/' ? 'index.html' : p))
    if (method !== 'GET') {
      check(
        req.headers['x-endwise'] === '1' &&
          (!req.headers.origin || req.headers.origin === (origin || 'http://' + req.headers.host)),
        'Invalid request origin.',
        403,
      )
    }
    const token = req.headers.cookie?.match(/(?:^|;\s*)endwise=([\w-]+)/)?.[1] || ''
    const cookie = (v, ttl) =>
      res.setHeader(
        'Set-Cookie',
        'endwise=' +
          v +
          '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
          ttl +
          (secure ? '; Secure' : ''),
      )
    const json = async () => JSON.parse((await body(req)).toString() || '{}')
    if (post && p === '/api/login') {
      const data = await json()
      limit(
        'login:' +
          (process.env.TRUST_PROXY === '1'
            ? req.headers['x-forwarded-for']?.split(',').at(-1)
            : req.socket.remoteAddress),
        60,
      )
      limit('account:' + normalize(data.email), 12)
      if (data.activate) check(data.code, 'Enter the invitation code.')
      const key = await authenticate(data)
      cookie(key, 604800)
      return send(session(key))
    }
    const user = session(token)
    if (method === 'GET' && p === '/api/me')
      return send({
        user,
        analysis: !!process.env.OPENAI_API_KEY,
        youtubeAnalysis: !!process.env.GEMINI_API_KEY,
        inspect: !!process.env.YOUTUBE_API_KEY,
        maxBytes,
      })
    check(user, 'Please sign in.', 401)
    if (post && p === '/api/logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token))
      cookie('', 0)
      return send()
    }
    if (p === '/api/members') {
      check(user.admin, 'Administrator access required.', 403)
      if (method === 'GET')
        return send(
          db
            .prepare(
              'SELECT email,admin,0 expires FROM users UNION ALL SELECT email,admin,expires FROM invites WHERE expires>?',
            )
            .all(Date.now()),
        )
      const email = normalize((await json()).email)
      check(email !== user.email, 'You cannot remove yourself.')
      if (post) return send({ code: invite(email) })
      if (method === 'DELETE') {
        revoke(email)
        return send()
      }
    }
    if (post && p === '/api/inspect') {
      limit('inspect:' + user.email, 60)
      return send(await inspect((await json()).video))
    }
    if (post && p === '/api/uploads') {
      const { size } = await json()
      check(Number.isSafeInteger(size) && size > 0 && size <= maxBytes, 'Invalid file size.')
      cleanup()
      const reserved = db.prepare('SELECT sum(size) AS used FROM uploads').get().used || 0
      const used = list().reduce((a, r) => {
        const upload = load(r.id).game.config.upload
        return a + (upload ? statSync(movie(upload), { throwIfNoEntry: false })?.size || 0 : 0)
      }, 0)
      check(
        used + reserved + size <= maxClub,
        'Club storage limit reached. Ask an admin to free space.',
        413,
      )
      return send({ id: startUpload(user.email, size) })
    }
    if (method === 'PUT' && p.startsWith('/api/uploads/')) {
      const chunk = await body(req, 8 * 1024 ** 2)
      const u = db.prepare('SELECT * FROM uploads WHERE id=? AND owner=?').get(p.slice(13), user.email)
      check(u, 'Upload not found.', 404)
      const path = movie(u.id),
        offset = statSync(path, { throwIfNoEntry: false })?.size || 0
      check(
        String(offset) === url.searchParams.get('offset') && offset + chunk.length <= u.size,
        'Upload offset mismatch.',
        409,
      )
      appendFileSync(path, chunk, { mode: 0o600 })
      return send({ offset: offset + chunk.length })
    }
    if (method === 'GET' && p === '/api/games')
      return send({
        active: active?.id,
        games: list().map(({ owner, job, ...r }) => ({
          ...r,
          canDelete: !!user.admin || owner === user.email,
          job: job && { ...job, log: undefined },
        })),
      })
    if (post && p === '/api/import') {
      const { csv: source, title } = z
        .object({ csv: z.string().max(2000000), title: z.string().trim().min(1).max(150) })
        .parse(JSON.parse((await body(req, 2500000)).toString()))
      let parsed
      try {
        parsed = readShots(source)
      } catch (err) {
        check(false, err.message)
      }
      idle()
      const g = createGame({ ...parsed.config, title }, user.email)
      Object.assign(g, { ends: parsed.ends, imported: true, strategy: parsed.strategy })
      publish(g)
      return send({ id: g.id })
    }
    if (post && p === '/api/overhead') {
      const draft = draftSchema.parse(JSON.parse((await body(req, 600000)).toString()))
      check(draft.video, 'Provide a YouTube link for club playback.')
      const problem = validateDraft(draft)
      check(!problem, problem)
      const { rows, ...config } = draft
      const ends = scanEnds(rows, config.start)
      idle()
      const g = createGame(
        { ...config, source: 'youtube', quality: 'Overhead', hammer: null },
        user.email,
      )
      g.ends = ends
      publish(g)
      return send({ id: g.id })
    }
    if (post && p === '/api/games') {
      const c = cfg.parse(await json())
      c.modelProfile ??= defaultProfile(c.quality)
      idle()
      check(process.env.OPENAI_API_KEY, 'The server needs OPENAI_API_KEY.', 503)
      if (c.source === 'youtube') {
        check(c.video, 'Enter a YouTube link.')
        check(!c.upload, 'Select either YouTube or an MP4.')
        check(process.env.GEMINI_API_KEY, 'YouTube analysis needs GEMINI_API_KEY.', 503)
        const info = await inspect(c.video)
        c.end ??= info.duration
        check(
          c.end <= info.duration && c.end - c.start > 20 && c.end - c.start <= 21600,
          'Select between 21 seconds and six hours within this video.',
        )
        c.date = info.date
        c.title ||= info.chapters.find((ch) => ch.start === c.start)?.name || info.title
        idle()
        const g = createGame(c, user.email)
        start(g, 'analysis', c.quality === 'Quick' ? { requestLimit: quickLimit } : {})
        return send({ id: g.id })
      }
      check(c.upload, 'Upload the complete MP4 first.')
      check(c.quality !== 'Quick', 'Quick analysis requires a public YouTube video.')
      const duration = await recording(c.upload, user.email)
      c.end ??= Math.floor(duration)
      check(
        c.end <= duration + 1 && c.end - c.start > 20 && c.end - c.start <= 21600,
        'Choose 21 seconds to six hours within the recording.',
      )
      idle()
      check(
        db.prepare('DELETE FROM uploads WHERE id=?').run(c.upload).changes,
        'Upload already used.',
        409,
      )
      const g = createGame(c, user.email)
      start(g, 'analysis')
      return send({ id: g.id })
    }
    const match = p.match(/^\/api\/games\/([\w-]+)(?:\/(\w+))?$/)
    check(match, 'Not found.', 404)
    const [, id, action] = match
    const { game: g, owner, job, csv, revision } = load(id)
    if (method === 'GET') {
      if (action === 'movie') {
        check(g.config.upload, 'This game uses YouTube playback.', 404)
        return sendFile(res, movie(g.config.upload), req.headers.range)
      }
      if (action === 'csv') {
        res.setHeader('Content-Type', 'text/csv')
        return res.end(csv)
      }
      if (action === 'json') return send(g)
      return send({ game: g, revision, job })
    }
    if (post && action === 'cancel') {
      cancel(id)
      return send()
    }
    idle()
    if (method === 'DELETE' && !action) {
      check(user.admin || owner === user.email, 'Only the uploader or admin can delete this game.', 403)
      db.prepare('DELETE FROM games WHERE id=?').run(id)
      if (g.config.upload) rmSync(movie(g.config.upload), { force: true })
      return send()
    }
    check(post, 'Method not allowed.', 405)
    const data = await json()
    idle()
    check(
      load(id).revision === revision && (data.revision == null || data.revision === revision),
      'Game changed. Refresh and try again.',
      409,
    )
    if (action === 'recording') {
      check(
        user.admin || owner === user.email,
        'Only the uploader or an administrator can attach video.',
        403,
      )
      check(
        g.config.source === 'youtube' &&
          !g.config.upload &&
          g.config.quality !== 'Quick' &&
          job?.kind === 'analysis' &&
          ['interrupted', 'failed', 'cancelled'].includes(job.status),
        'Choose a paused Fast or Standard YouTube analysis.',
      )
      const { upload, streamTime, fileTime } = z
        .object({
          upload: z.uuid(),
          streamTime: z.int().min(g.config.start).max(g.config.end),
          fileTime: z.int().min(0),
        })
        .parse(data)
      const duration = await recording(upload, user.email)
      // Retain the original analysis clock for cached shots and member edits.
      const mediaOffset = streamTime - fileTime
      const start = Math.max(g.config.start, mediaOffset)
      const end = Math.min(g.config.end, Math.floor(mediaOffset + duration))
      const first = g.scout?.length ? Math.min(...g.scout.map((e) => e.start)) : g.config.start
      const last = g.scout?.length ? Math.max(...g.scout.map((e) => e.end)) : g.config.end
      check(
        fileTime < duration && start <= first && end >= last && end - start > 20,
        'The MP4 must cover all detected ends. Check the two matching times.',
      )
      idle()
      const current = load(id)
      check(
        current.revision === revision && current.job?.status === job.status,
        'Game changed. Refresh before attaching.',
        409,
      )
      Object.assign(g.config, { source: 'mp4', video: null, upload, mediaOffset, start, end })
      job.message = 'MP4 attached. Check the replay alignment, then resume with OpenAI.'
      job.status = 'interrupted'
      db.exec('BEGIN IMMEDIATE')
      try {
        check(
          db.prepare('DELETE FROM uploads WHERE id=? AND owner=?').run(upload, user.email).changes,
          'Upload already used.',
          409,
        )
        publish(g)
        saveJob(id, job)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      return send()
    }
    if (action === 'dismiss') {
      saveJob(id, null)
      return send()
    }
    if (action === 'delivery') {
      const row = z
        .object({
          number: z.int().min(1).max(g.config.ends),
          rock: z.int().min(1).max(16),
          color: team,
          previous: z.number().nullable(),
          at: z.int().min(g.config.start).lt(g.config.end),
          direction: z.enum(['Home', 'Away']).nullable(),
          called: z.string().trim().min(1).max(400),
          actual: z.string().trim().min(1).max(400),
          grade: z
            .union([z.literal(0), z.literal(25), z.literal(50), z.literal(75), z.literal(100)])
            .nullable(),
          back: z.number().positive().max(30).nullable(),
          hog: z.number().positive().max(60).nullable(),
        })
        .parse(data)
      check(g.config.quality === 'Quick', 'Use Fix end for this game.')
      let e = g.ends.find((e) => e.number === row.number)
      if (!e && row.previous === null) {
        e = {
          number: row.number,
          shots: [],
          partial: true,
          points: null,
          source: 'unknown',
          direction: null,
          start: row.at,
          observedHammer: null,
        }
        g.ends.push(e)
        g.ends.sort((a, b) => a.number - b.number)
        g.timelineVersion = 1
      }
      check(e, 'Choose an observed end.')
      const prev = e.shots.find((x) => x.at === row.previous)
      check(row.previous === null || prev, 'Shot changed. Refresh and try again.')
      check(!e.shots.some((s) => s !== prev && s.rock === row.rock), 'That rock is already assigned.')
      check(
        !g.ends.some((end) => end.shots.some((s) => s !== prev && s.at === row.at)),
        'That delivery time is taken.',
      )
      check(
        e.shots.every((s) => s === prev || s.rock == null || s.rock < row.rock === s.at < row.at),
        'Rock numbers must follow delivery order.',
      )
      check(
        !e.hammer || slotTeam(e.hammer, row.rock) === row.color,
        'Color and rock conflict. Confirm the hammer in Fix end first.',
      )
      const { number, previous, direction, ...shot } = row
      if (direction) e.direction = direction
      const target = prev || {}
      if (prev && prev.at !== row.at) {
        delete target.deliveryStart
        delete target.replayStart
      }
      if (!prev) e.shots.push(target)
      Object.assign(target, shot, {
        provisional: false,
        confidence: 'Med',
        status: 'confirmed',
        depth: 'Member confirmed',
        reviewed: true,
        far: row.hog == null ? null : row.at + row.hog,
        why: row.grade == null ? '' : 'Member grade',
      })
      e.shots.sort((a, b) => a.at - b.at)
      delete g.strategy
      publish(g)
      return send()
    }
    if (action === 'fix') {
      const patch = z
        .object({
          number: z.int(),
          hammer: team.nullable(),
          points: z.int().min(-8).max(8).nullable(),
          shift: z.int().min(-15).max(15),
          direction: z.enum(['Home', 'Away']).nullable().optional(),
        })
        .parse(data)
      const e = g.ends.find((e) => e.number === patch.number)
      check(e, 'End not found.')
      if (patch.direction !== undefined) e.direction = patch.direction
      const delta = patch.shift - (e.shift || 0)
      check(
        e.shots.every((s) => s.rock == null || (s.rock + delta >= 1 && s.rock + delta <= 16)),
        'Shift would remove a delivery. Re-align instead.',
      )
      for (const s of e.shots) if (s.rock != null) s.rock += delta
      if (e.points !== patch.points) e.source = patch.points == null ? 'unknown' : 'manual'
      Object.assign(e, { hammerOverride: patch.hammer, points: patch.points, shift: patch.shift })
      if (!g.strategy?.imported) delete g.strategy
      publish(g)
      return send()
    }
    check(process.env.OPENAI_API_KEY, 'Set OPENAI_API_KEY to continue.', 503)
    if (action === 'resume') {
      check(['failed', 'cancelled', 'interrupted'].includes(job?.status), 'No resumable job.')
      start(g, job.kind, job.options)
    } else if (action === 'strategy') {
      check(
        g.ends.some((e) => e.shots.some((s) => s.rock != null && !s.provisional)),
        'Confirm rock numbers before generating decisions.',
      )
      const profile = modelProfile.parse(
        data.modelProfile ?? g.config.modelProfile ?? defaultProfile(g.config.quality),
      )
      start(g, 'strategy', { modelProfile: profile })
    } else if (action === 'repair') {
      check(
        !['Quick', 'Overhead'].includes(g.config.quality) && !g.imported,
        'Quick reviews can be corrected manually. Use Fast for per-shot repairs.',
      )
      const options = z
        .object({
          mode: z.enum(['align', 'grade']),
          broom: z.boolean(),
          ends: z.array(z.int().min(1).max(12)),
        })
        .parse(data)
      check(
        options.ends.every((n) => g.ends.some((e) => e.number === n)),
        'Select existing ends.',
      )
      start(g, 'repair', options)
    } else check(false, 'Not found.', 404)
    send()
  } catch (err) {
    if (res.headersSent) return res.destroy()
    res.statusCode = err.status || (err instanceof SyntaxError || err instanceof z.ZodError ? 400 : 500)
    if (res.statusCode === 500) console.error(err.name, err.code)
    send({
      error:
        res.statusCode === 500
          ? 'Server error. Check server storage and configuration.'
          : err instanceof z.ZodError
            ? 'Check input fields.'
            : err.message,
    })
  }
})
recover()
cleanup()
setInterval(() => {
  cleanup()
  for (const [k, v] of limits) if (v.until < Date.now()) limits.delete(k)
}, 3600000).unref()
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () =>
  console.log('Endwise listening on port ' + server.address().port),
)
