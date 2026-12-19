import React from 'react'
import { Check, Search, Video } from 'lucide-react'
import { api } from './common'
import { time, seconds, videoId } from '../shared/curling'

// A shared link can point to an individual delivery. Use the time to pick
// its containing game, keeping the entire draw in the analysis range.
function linkTime(value, start) {
  try {
    const params = new URL(value).searchParams
    const raw = params.get('t') || params.get('start')
    const match = raw && raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
    if (match)
      return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0)
  } catch {
    /* A plain video ID has no URL parameters. */
  }
  try {
    return seconds(start)
  } catch {
    return 0
  }
}

export function YouTubePicker({
  value,
  onChange,
  canInspect,
  info,
  start,
  end,
  onPick,
  busy,
  fail,
  optional = false,
}) {
  async function inspect() {
    fail('')
    busy('Inspecting…')
    try {
      const data = await api('inspect', 'POST', { video: videoId(value) })
      const at = linkTime(value, start)
      const draw = data.games.find((g) => g.start <= at && at < g.end) || data.games[0]
      onPick(data, draw || { start: 0, end: data.duration, name: '' })
    } catch (e) {
      fail(e.message)
    } finally {
      busy('')
    }
  }
  const selected = (r) => start === time(r.start) && end === time(r.end)
  const games = info?.games || []
  const chapters =
    info?.chapters
      .filter((c) => !games.some((g) => g.start === c.start && g.end === c.end))
      .map(chapterChoice) || []
  const range = (r) => time(r.start) + ' – ' + time(r.end)
  function chapterChoice(c) {
    const owner = games.find((g) => c.start >= g.start && c.start < g.end)
    const opening = owner?.start === c.start
    const name = owner ? owner.name + ' · ' + (opening ? 'Opening' : c.name) : c.name
    const number = Number(c.name.match(/^end\s*#?\s*(\d{1,2})\b/i)?.[1])
    return { ...c, name, firstEnd: number >= 1 && number <= 12 ? number : 1 }
  }
  return (
    <>
      <div>
        <label htmlFor="youtube-input">
          {optional ? 'YouTube link' : 'YouTube URL or video ID'}
        </label>
        <div className="row video-input">
          <div className="inputIcon">
            <Video />
            <input
              id="youtube-input"
              value={value}
              required={!optional}
              placeholder="Paste a YouTube link"
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canInspect && value.trim()) {
                  e.preventDefault()
                  inspect()
                }
              }}
            />
          </div>
          {(!optional || canInspect) && (
            <button type="button" disabled={!canInspect || !value.trim()} onClick={inspect}>
              <Search /> Inspect
            </button>
          )}
        </div>
      </div>
      {info && (
        <div className="notice video-ranges">
          <div>
            <strong>{info.title}</strong>
            <small>
              {info.channel} · {time(info.duration)}
            </small>
          </div>
          {!!games.length && (
            <>
              <strong>Full games</strong>
              {games.map((g) => (
                <button
                  type="button"
                  key={g.start}
                  aria-label={time(g.start) + ' ' + g.name}
                  aria-pressed={selected(g)}
                  onClick={() => onPick(info, g)}
                >
                  <span>{g.name}</span>
                  <small>{range(g)}</small>
                  {selected(g) && <Check />}
                </button>
              ))}
            </>
          )}
          {!!chapters.length && (
            <label>
              {games.length ? 'Or select a shorter chapter' : 'YouTube chapters'}
              <select
                value={chapters.find(selected)?.start ?? ''}
                onChange={(e) => {
                  const c = chapters.find((c) => c.start === Number(e.target.value))
                  if (c) onPick(info, c)
                }}
              >
                <option value="" disabled>
                  Choose a chapter…
                </option>
                {chapters.map((c) => (
                  <option key={c.start} value={c.start}>
                    {range(c)} · {c.name}
                  </option>
                ))}
              </select>
              {!!games.length && (
                <small>Chapters run to the next timestamp and can include multiple ends.</small>
              )}
            </label>
          )}
          {!info.chapters.length && <small>No chapters listed. Set the range below.</small>}
        </div>
      )}
    </>
  )
}
