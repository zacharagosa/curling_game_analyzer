import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { seconds, videoId } from '../shared/curling.js'
import { check } from './store.js'
const run = promisify(execFile)
export function chapters(description, duration) {
  const times = []
  for (const line of description.split('\n')) {
    // League descriptions can list local start times before the video chapter markers.
    const m = line.match(
      /(?:^|\s|\[)((?:\d+:)?\d{1,2}:\d\d)(?!\s*[ap]\.?m\b)(?:\]|\s|$)/i,
    )
    if (!m) continue
    let start
    try {
      start = seconds(m[1])
    } catch {
      continue
    }
    if (start >= duration || start <= (times.at(-1)?.start ?? -1)) continue
    times.push({
      start,
      name:
        line.replace(m[0], ' ').replace(/^[\s\-–:]+|[\s\-–:]+$/g, '') ||
        'Chapter ' + (times.length + 1),
    })
  }
  return times.map((c, i) => ({ ...c, end: times[i + 1]?.start ?? duration }))
}
// A matchup marks a draw. End chapters can skip numbers, so only the next
// matchup (or the end of the recording) closes the current draw.
export function gameRanges(markers, duration) {
  const matchup = /\b(?:vs\.?|versus|v\.)\s+\S/i
  const draw = /^(?:(?:early|late|first|second|third|fourth|\d+(?:st|nd|rd|th))\s+(?:draw|game)\b|(?:draw|game)(?:\s*#?\s*\d+\b|$))/i
  const starts = markers.filter(({ name }) => {
    if (/\bend\s*#?\s*(?:[2-9]|1[0-2])\b/i.test(name)) return false
    return matchup.test(name) || draw.test(name)
  })
  return starts.map(({ start, name }, i) => ({
    name,
    start,
    end: starts[i + 1]?.start ?? duration,
  }))
}
export async function inspect(input) {
  const id = videoId(input)
  check(
    process.env.YOUTUBE_API_KEY,
    'YouTube inspection needs YOUTUBE_API_KEY. You can enter the range manually.',
    503,
  )
  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=' + id,
    { headers: { 'X-Goog-Api-Key': process.env.YOUTUBE_API_KEY }, signal: AbortSignal.timeout(15000) },
  )
  const data = await res.json()
  check(
    res.ok,
    'YouTube inspection failed (' +
      res.status +
      '): ' +
      (data.error?.errors?.[0]?.reason || res.statusText),
    502,
  )
  const item = data.items[0]
  check(item, 'No public YouTube video found.', 404)
  const [, days, h, m, s] =
    item.contentDetails.duration.match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) || []
  const duration = (+days || 0) * 86400 + (+h || 0) * 3600 + (+m || 0) * 60 + (+s || 0)
  check(duration, 'Recording duration unavailable.')
  const markers = chapters(item.snippet.description, duration)
  const sheet = item.snippet.title.match(/\bsheet\s*#?\s*([1-9]\d?)\b/i)
  return {
    id,
    title: item.snippet.title,
    sheet: sheet ? Number(sheet[1]) : null,
    channel: item.snippet.channelTitle,
    date: item.snippet.publishedAt,
    duration,
    chapters: markers,
    games: gameRanges(markers, duration),
  }
}
const input = ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0']
export async function probe(path) {
  try {
    const { stdout } = await run(
      'ffprobe',
      [
        ...input,
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height:format=duration',
        '-of',
        'json',
        path,
      ],
      { timeout: 20000 },
    )
    const { streams, format } = JSON.parse(stdout)
    if (streams[0]?.width * streams[0]?.height <= 3840 * 2160 && +format.duration > 20)
      return +format.duration
  } catch {}
  throw Object.assign(Error('Use a valid MP4 video longer than 20 seconds, up to 4K.'), { status: 400 })
}
// Only the local MP4 is decoded. No audio tracks or external references.
export async function frames(path, { start, end, fps, width = 1024, crop }, signal) {
  const filter = ['fps=' + fps, crop, 'scale=' + width + ':-2'].filter(Boolean).join(',')
  const { stdout } = await run(
    'ffmpeg',
    [
      ...input,
      '-threads',
      '2',
      '-ss',
      String(start),
      '-i',
      path,
      '-t',
      String(end - start),
      '-an',
      '-sn',
      '-dn',
      '-vf',
      filter,
      '-threads',
      '2',
      '-q:v',
      '4',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1',
    ],
    { encoding: 'buffer', signal, maxBuffer: 36 * 1024 * 1024, timeout: 180000 },
  )
  const images = []
  let offset = 0
  while (offset < stdout.length) {
    const stop = stdout.indexOf(Buffer.from([255, 217]), offset)
    if (stop < 0) break
    images.push({ at: start + (images.length + 0.5) / fps, bytes: stdout.subarray(offset, stop + 2) })
    offset = stop + 2
  }
  if (!images.length) throw Error('No frames at ' + start + 's. Verify the recording and range.')
  return images
}
