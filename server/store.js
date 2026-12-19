import { restoreTimeline } from '../shared/timeline.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { csv, recalculate } from '../shared/curling.js'

export const root = resolve(process.env.DATA_DIR || 'data')
mkdirSync(root, { recursive: true, mode: 0o700 })
export const db = new DatabaseSync(join(root, 'club.sqlite'))
db.exec(`
 PRAGMA busy_timeout=5000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY, salt TEXT,hash BLOB,admin INTEGER);
 CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY,email TEXT UNIQUE,admin INTEGER,expires INTEGER);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT REFERENCES users(email) ON DELETE CASCADE,expires INTEGER);
 CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,owner TEXT,title TEXT,created TEXT,body TEXT,csv TEXT,job TEXT,revision INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS cache(game TEXT REFERENCES games(id) ON DELETE CASCADE,key TEXT,value TEXT,PRIMARY KEY(game,key));
 CREATE INDEX IF NOT EXISTS cache_request ON cache(key);
 CREATE TABLE IF NOT EXISTS uploads(id TEXT PRIMARY KEY,owner TEXT,size INTEGER,expires INTEGER);
`)
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(Error(message), { status })
}
export const random = () => randomBytes(32).toString('base64url')
export const digest = (v) => createHash('sha256').update(v).digest('hex')
const derive = (pass, salt) => promisify(scrypt)(pass, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 })
export function normalize(email) {
  const value = String(email || '')
    .trim()
    .toLowerCase()
  check(value.length < 255 && /^\S+@[^@\s]+\.\S+$/.test(value), 'Enter a valid email.')
  return value
}
export function invite(email, admin = false, code = random()) {
  email = normalize(email)
  check(!db.prepare('SELECT email FROM users WHERE email=?').get(email), 'Already a member.')
  check(code.length >= 32, 'Invitation must contain at least 32 random characters.')
  db.prepare('INSERT OR REPLACE INTO invites VALUES(?,?,?,?)').run(
    digest(code),
    email,
    +admin,
    Date.now() + 48 * 3600e3,
  )
  return code
}
export async function authenticate({ email, password, code }) {
  email = normalize(email)
  check(typeof password === 'string' && password.length <= 256, 'Invalid password.')
  if (code) {
    check(
      typeof code === 'string' && password.length >= 12,
      'Choose a password with at least 12 characters.',
    )
    const salt = random(),
      hash = await derive(password, salt)
    const row = db
      .prepare('DELETE FROM invites WHERE email=? AND code=? AND expires>? RETURNING admin')
      .get(email, digest(code.trim()), Date.now())
    check(row, 'Invitation is invalid or expired.', 403)
    db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(email, salt, hash, row.admin)
  } else {
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(email)
    const hash = await derive(password, u?.salt || random())
    check(u && timingSafeEqual(hash, u.hash), 'Email or password is incorrect.', 401)
    check(
      db.prepare('SELECT email FROM users WHERE email=? AND salt=?').get(email, u.salt),
      'Sign in again.',
      401,
    )
  }
  const token = random()
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), email, Date.now() + 7 * 86400e3)
  return token
}
export function session(token) {
  return db
    .prepare('SELECT email,admin FROM sessions JOIN users USING(email) WHERE token=? AND expires>?')
    .get(digest(token), Date.now())
}
export function revoke(email) {
  db.prepare('DELETE FROM invites WHERE email=?').run(email)
  db.prepare('DELETE FROM users WHERE email=?').run(email)
}
export const movie = (id) => join(root, id + '.mp4')
export function cleanup() {
  for (const table of ['sessions', 'invites'])
    db.prepare('DELETE FROM ' + table + ' WHERE expires<?').run(Date.now())
  for (const { id } of db.prepare('DELETE FROM uploads WHERE expires<? RETURNING id').all(Date.now()))
    rmSync(movie(id), { force: true })
}
export function startUpload(owner, size) {
  const id = randomUUID()
  db.prepare('INSERT INTO uploads VALUES(?,?,?,?)').run(id, owner, size, Date.now() + 86400e3)
  return id
}
export function createGame(config, owner) {
  const base =
    (config.video || 'mp4-' + randomUUID()) +
    '-' +
    config.start +
    (config.end - config.start < 1800 ? '-' + config.end : '')
  let id = base
  if (db.prepare('SELECT 1 FROM games WHERE id=?').get(id)) id += '-' + Date.now()
  const created = new Date().toISOString(),
    title = config.title || 'Sheet ' + config.sheet + ' · ' + (config.video || 'MP4')
  const g = { id, config, created, title, ends: [], scout: null, analysisVersion: 2 }
  db.prepare('INSERT INTO games(id,owner,title,created) VALUES(?,?,?,?)').run(id, owner, title, created)
  publish(g)
  return g
}
export function publish(g) {
  recalculate(g)
  db.prepare('UPDATE games SET body=?,csv=?,revision=revision+1 WHERE id=?').run(
    JSON.stringify(g),
    csv(g),
    g.id,
  )
}
export function load(id) {
  const row = db.prepare('SELECT * FROM games WHERE id=?').get(id)
  check(row, 'Game not found.', 404)
  const game = JSON.parse(row.body)
  // Older games stored a near-hog URL. Refresh derived exports in memory only.
  if (restoreTimeline(game) || !row.csv?.split('\n', 1)[0].includes(',Shot Timestamp,')) {
    recalculate(game)
    row.csv = csv(game)
  }
  return { ...row, game, job: JSON.parse(row.job) }
}
export function saveJob(id, job) {
  db.prepare('UPDATE games SET job=? WHERE id=?').run(JSON.stringify(job), id)
}
export function list() {
  return db
    .prepare('SELECT id,title,created,owner,revision,job FROM games ORDER BY created DESC')
    .all()
    .map((r) => ({ ...r, job: JSON.parse(r.job) }))
}
