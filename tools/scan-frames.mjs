import { readSync } from 'node:fs'
import { detector, height, width, Tracker } from '../shared/vision.js'
const start = Number(process.argv[2]),
  cameras = JSON.parse(process.argv[3])
const frame = Buffer.alloc(width * height * 4),
  read = detector(),
  tracker = new Tracker()
const rows = []
for (let i = 0; ; i++) {
  let size = 0
  while (size < frame.length) {
    const n = readSync(0, frame, size, frame.length - size)
    if (!n) break
    size += n
  }
  if (!size) break
  if (size !== frame.length) throw Error('Incomplete frame')
  const shot = tracker.feed(start + i / 5, read(frame, cameras))
  if (!shot) continue
  const prev = rows.at(-1)
  const end = prev ? Math.min(12, prev.end + Number(prev.direction !== shot.direction)) : 1
  rows.push({ ...shot, end, rock: null, checked: false, call: null, target: null, final: false })
}
process.stdout.write(JSON.stringify(rows))
