import { boardProblem, distance, round } from './overhead.js'

// Bottom two cameras of a 16:9 four-view broadcast, resampled to a common scale.
export const width = 1024,
  height = 288
export const directions = ['Home', 'Away']
export const defaultCameras = [
  { x: 135, y: 156, r: 140 },
  { x: 864, y: 131, r: 139 },
]
export function toSheet(point, c, i) {
  const scale = 6 / c.r
  return { x: round((point.x - c.x) * scale * (i ? 1 : -1)), y: round((point.y - c.y) * scale) }
}

// Flood-fill bright handles, rejecting the colored house rings by area and shape.
// A dark arc around the handle helps reject markings on the ice.
export function detector() {
  const mask = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  return (rgba, cameras = defaultCameras) => {
    const boards = [[], []]
    let ice = 0
    for (let j = 0, p = 0; j < mask.length; j++, p += 4) {
      const r = rgba[p],
        g = rgba[p + 1],
        b = rgba[p + 2]
      if (r > 115 && g > 115 && b > 115 && Math.max(r, g, b) - Math.min(r, g, b) < 55) ice++
      mask[j] =
        r > 85 && r > 1.38 * g && r > 1.28 * b && r - g >= 34
          ? 1
          : r > 107 && g > 83 && g > 1.36 * b && r > 1.5 * b && g >= r * 0.68 && g < r * 1.18
            ? 2
            : 0
    }
    if (ice < mask.length * 0.12) return null
    for (let j = 0; j < mask.length; j++) {
      const label = mask[j]
      if (!label) continue
      const i = Number(j % width >= width / 2),
        c = cameras[i],
        radius = c.r * 0.08
      let size = 1,
        left = width,
        right = 0,
        top = height,
        bottom = 0,
        sx = 0,
        sy = 0
      queue[0] = j
      mask[j] = 0
      for (let n = 0; n < size; n++) {
        const p = queue[n],
          x = p % width,
          y = Math.floor(p / width)
        sx += x
        sy += y
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
        for (let k = 0; k < 4; k++) {
          const v = p + (k === 0 ? -1 : k === 1 ? 1 : k === 2 ? -width : width)
          if (mask[v] === label && !(k === 0 && !x) && !(k === 1 && x === width - 1)) {
            mask[v] = 0
            queue[size++] = v
          }
        }
      }
      const w = right - left + 1,
        h = bottom - top + 1
      if (
        size < 0.075 * radius ** 2 ||
        size > 2.45 * radius ** 2 ||
        w > radius * 2 ||
        h > radius * 2 ||
        size < 0.22 * w * h ||
        w > 4 * h ||
        h > 4 * w
      )
        continue
      const x = sx / size,
        y = sy / size
      let dark = 0
      for (let k = 0; k < 16; k++) {
        const t = (k * Math.PI) / 8
        const a = Math.round(x + Math.cos(t) * radius * 0.81),
          b = Math.round(y + Math.sin(t) * radius * 0.81)
        if (a < 0 || a >= width || b < 0 || b >= height) continue
        const p = 4 * (b * width + a)
        if (rgba[p] + rgba[p + 1] + rgba[p + 2] < 300) dark++
      }
      if (dark < 5) continue
      const point = toSheet({ x, y }, c, i)
      if (Math.abs(point.y) > 7.5 || point.x > 6.5 || point.x < -21) continue
      boards[i].push({ ...point, color: label === 1 ? 'Red' : 'Yellow' })
    }
    return boards
  }
}

const same = (s, t, margin = 0.31) => s.color === t.color && distance(s, t) < margin
function stable(history, i) {
  if (history.length < 4 || history.at(-1).t - history[0].t < 0.56) return null
  // Use a full window, including its beginning and end, not the last frame of a collision.
  const board = history.at(-1).boards[i]
  if (boardProblem(board)) return null
  const matches = history.filter(
    (f) =>
      f.boards[i].length === board.length &&
      f.boards[i].every((s) => board.some((b) => same(s, b, 0.2))),
  )
  if (matches.length < history.length * 0.8 || matches[0].t > history[0].t + 0.25) return null
  return board.map((s) => {
    const samples = matches.map((f) => f.boards[i].find((p) => same(s, p, 0.2)))
    const avg = (k) => round(samples.reduce((n, p) => n + p[k], 0) / samples.length)
    return { color: s.color, x: avg('x'), y: avg('y') }
  })
}

// Timestamps are media seconds, never wall-clock time. Reset all motion on discontinuities.
export class Tracker {
  constructor() {
    this.reset()
  }
  reset() {
    this.history = []
    this.departures = []
    this.pending = null
    this.last = -Infinity
  }
  feed(t, boards) {
    if (!boards || !Number.isFinite(t)) {
      this.reset()
      return
    }
    const prev = this.history.at(-1)?.t
    if (t < prev || t - prev > 0.9) this.reset()
    if (t - prev < 0.105 && t >= prev) return
    this.history.push({ t, boards })
    this.history = this.history.filter((f) => t - f.t <= 6)
    if (this.pending) {
      const { arrival, i, before, color, departure } = this.pending
      if (t - arrival < 2.6) return
      const after = stable(
        this.history.filter((f) => t - f.t <= 1.05),
        i,
      )
      if (!after && t - arrival < 8) return
      this.pending = null
      return { arrival, direction: directions[i], color, before, after, departure }
    }
    if (t - this.last < 15) return
    // Require three sightings along a plausible path. Only arrivals count.
    // A matching departure in the opposite view can improve the replay cue.
    this.departures = this.departures.filter((d) => t - d.at <= 27)
    const recent = this.history
      .slice(0, -1)
      .filter((f) => t - f.t <= 1)
      .reverse()
    for (let i = 0; i < 2; i++) {
      for (const end of boards[i]) {
        if (end.x < -10 || end.x > -3.5) continue
        for (const start of recent) {
          const dt = t - start.t
          if (dt < 0.28) continue
          for (const a of start.boards[i]) {
            const dx = end.x - a.x
            if (
              a.color !== end.color ||
              Math.abs(dx) < 2 ||
              Math.abs(dx) > dt * 17 ||
              Math.abs(a.y - end.y) > 1.3
            )
              continue
            if (dx > 0 ? a.x > -8 : a.x < -5 || Math.abs(a.y) > 2) continue
            const passing = recent.some((f) => {
              const r = (f.t - start.t) / dt
              if (r < 0.15 || r > 0.85) return false
              return f.boards[i].some((s) =>
                same(s, { color: a.color, x: a.x + dx * r, y: a.y + (end.y - a.y) * r }, 0.37),
              )
            })
            if (!passing) continue
            if (dx < 0) {
              if (!this.departures.some((d) => d.i === i && d.color === a.color && t - d.at < 3))
                this.departures.push({ i, at: round(t), color: a.color })
              continue
            }
            const prior = this.history.filter((f) => f.t < start.t)
            // Find the most recent stable board before the arrival enters the crop.
            let before = null
            for (let stop = prior.length; stop >= 4 && !before; stop--) {
              const window = prior.slice(0, stop).filter((f) => prior[stop - 1].t - f.t <= 1)
              before = stable(window, i)
            }
            if (before?.some((b) => same(b, a) || same(b, end))) continue
            const departures = this.departures.filter(
              (d) => d.i !== i && d.color === a.color && t - d.at >= 9,
            )
            const departure = departures.length === 1 ? departures[0].at : null
            this.pending = { arrival: round(t), i, before, color: a.color, departure }
            this.departures = []
            this.last = t
            return
          }
        }
      }
    }
  }
}
