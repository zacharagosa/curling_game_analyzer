import { execFileSync } from 'node:child_process'
import { defaultCameras, height, width } from '../shared/vision.js'

export function paint(boards) {
  const rgba = Buffer.alloc(width * height * 4, 222)
  function circle(cx, cy, r, rgb) {
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(height - 1, cy + r); y++)
      for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(width - 1, cx + r); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) rgba.set(rgb, 4 * (x + y * width))
      }
  }
  for (const [i, c] of defaultCameras.entries()) {
    const colors = [
      [166, 49, 47],
      [223, 217, 210],
      [35, 63, 120],
      [215, 212, 208],
    ]
    ;[6, 4, 2, 0.5].forEach((r, j) => circle(c.x, c.y, (c.r * r) / 6, colors[j]))
    for (const s of boards[i]) {
      const x = c.x + ((s.x * c.r) / 6) * (i ? 1 : -1),
        y = c.y + (s.y * c.r) / 6
      circle(x, y, (0.48 * c.r) / 6, [42, 41, 40])
      circle(x, y, (0.25 * c.r) / 6, s.color === 'Red' ? [215, 31, 27] : [223, 184, 45])
    }
  }
  return rgba
}

export function broadcast(path) {
  const frames = []
  const yellow = { x: 3, y: 1, color: 'Yellow' }
  for (let i = 0; i < 45; i++) {
    const red = { x: Math.min(0, -17 + (i - 10) * 1.6), y: 0, color: 'Red' }
    frames.push(paint([[yellow, ...(i >= 10 ? [red] : [])], []]))
  }
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-s',
      width + 'x' + height,
      '-r',
      '5',
      '-pix_fmt',
      'rgba',
      '-i',
      'pipe:0',
      '-vf',
      'pad=iw:2*ih:0:ih:color=gray',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-y',
      path,
    ],
    { input: Buffer.concat(frames) },
  )
}
