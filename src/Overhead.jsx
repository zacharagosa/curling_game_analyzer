import React, { useEffect, useRef, useState } from 'react'
import { ScanLine, Play, Square, Trash2, Check, Crosshair } from 'lucide-react'
import { api, Modal, Dot, pct } from './common'
import { yt } from './Player'
import { YouTubePicker } from './YouTubePicker'
import { videoId, time, seconds, teams, mean } from '../shared/curling'
import {
  boardProblem,
  calls,
  countHouse,
  countLabel,
  evaluate,
  round,
  distance,
  referenceShot,
  numberFullEnd,
} from '../shared/overhead'
import { directions, defaultCameras, width, height } from '../shared/vision'
import { draftSchema, validateDraft } from '../shared/scanDraft'
import { scanStats } from '../shared/scanTest'
import { scanPlayback } from './scanPlayback'
import './overhead.css'

const urlFor = (id) => (id ? 'https://www.youtube.com/watch?v=' + id : '')
const choices = (n, label) =>
  Array.from({ length: n }, (_, i) => (
    <option key={i} value={i + 1}>
      {label} {i + 1}
    </option>
  ))

function Diagram({ shot, side, tool, patch }) {
  const board = shot[side]
  const target = side === 'after' && (shot.call === 'Draw to button' ? { x: 0, y: 0 } : shot.target)
  function click(e) {
    const r = e.currentTarget.getBoundingClientRect()
    const point = {
      x: round((((e.clientX - r.left) / r.width) * 240) / 9 - 18),
      y: round(((e.clientY - r.top) / r.height) * 16 - 8),
    }
    if (point.x > 6.5 || Math.abs(point.y) > 7.5) return
    if (tool === 'Target') {
      if (side === 'after') patch({ target: point })
      return
    }
    const index = board?.findIndex((b) => distance(b, point) < 0.58) ?? -1
    if (index < 0 && board?.length >= 16) return
    patch({
      [side]:
        index < 0
          ? [...(board || []), { ...point, color: tool }]
          : board.filter((_, i) => i !== index),
    })
  }
  return (
    <div className="ice-board">
      <div className="spread">
        <b>{side === 'before' ? 'Before' : 'After'}</b>
        <button className="link" onClick={() => patch({ [side]: [] })}>
          {board?.length ? 'Clear' : 'Set empty'}
        </button>
      </div>
      <svg viewBox="0 0 240 144" onClick={click} aria-label={side + ' board'}>
        <g transform="translate(162 72) scale(9)">
          {[6, 4, 2, 0.5].map((r, i) => (
            <circle key={r} r={r} fill={['#a8c5fe', 'white', '#fac2c0', 'white'][i]} />
          ))}
          <path d="M-18 0H8 M0 -8V8" stroke="#89a3c2" strokeWidth=".08" />
          {board?.map((s, i) => (
            <circle
              key={i}
              cx={s.x}
              cy={s.y}
              r=".48"
              stroke="#152440"
              strokeWidth=".18"
              fill={s.color === 'Red' ? '#ef272e' : '#ffd339'}
            />
          ))}
          {target && (
            <path
              transform={'translate(' + target.x + ' ' + target.y + ')'}
              d="M-1 0 H1 M0 -1 V1"
              stroke="#0058b3"
              strokeWidth=".23"
            />
          )}
        </g>
      </svg>
      <small>
        {boardProblem(board) || countLabel(board)} · {board?.length ?? '–'} in play
      </small>
    </div>
  )
}

function ShotEditor({ shot, change, remove, replay, hint, number }) {
  const [tool, setTool] = useState('Red')
  const patch = (fields) =>
    change({
      ...shot,
      checked: false,
      final: false,
      ...fields,
      departure: fields.direction || fields.color ? null : shot.departure,
    })
  const result = evaluate(shot)
  const custom = ['Draw to target', 'Guard'].includes(shot.call)
  const canCheck = !boardProblem(shot.before) && !boardProblem(shot.after)
  return (
    <div className="shot-editor">
      <div className="spread">
        <h3>Arrival · {time(shot.arrival)}</h3>
        <div className="row">
          <button onClick={replay}>
            <Play />
            Replay
          </button>
          <button className="icon" aria-label="Remove detection" onClick={remove}>
            <Trash2 />
          </button>
        </div>
      </div>
      <div className="row">
        <select
          aria-label="Scan end"
          value={shot.end}
          onChange={(e) => patch({ end: +e.target.value })}
        >
          {choices(12, 'End')}
        </select>
        <select
          aria-label="Scan rock"
          value={shot.rock || ''}
          onChange={(e) => patch({ rock: +e.target.value || null })}
        >
          <option value="">Rock ?</option>
          {choices(16, 'R')}
        </select>
        <select
          aria-label="Throwing team"
          value={shot.color}
          onChange={(e) => patch({ color: e.target.value })}
        >
          {teams.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Target house"
          value={shot.direction}
          onChange={(e) => patch({ direction: e.target.value })}
        >
          {directions.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </div>
      {hint && (
        <div className="spread">
          <small>
            {hint.reviewed ? 'Reviewed call' : 'Saved observation'} · E{hint.end} R{hint.rock} ·{' '}
            {hint.label || 'Unknown'}
          </small>
          <button
            onClick={() => {
              setTool('Red')
              patch({ end: hint.end, rock: hint.rock, call: hint.call, target: null })
            }}
          >
            {hint.call ? 'Use rock & call' : 'Use rock'}
          </button>
        </div>
      )}
      {number && <button onClick={number}>Number this end 1–16</button>}
      <label>
        Intended shot
        <select
          value={shot.call || ''}
          onChange={(e) => {
            setTool('Red')
            patch({ call: e.target.value || null, target: null })
          }}
        >
          <option value="">Unknown · leave ungraded</option>
          {calls.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <div className="row">
        {teams.map((t) => (
          <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)}>
            <Dot team={t} />
            {t}
          </button>
        ))}
        {custom && (
          <button aria-pressed={tool === 'Target'} onClick={() => setTool('Target')}>
            <Crosshair /> Target
          </button>
        )}
      </div>
      <small>
        {tool === 'Target'
          ? 'Click the intended spot on the After board.'
          : 'Click to add or remove a stone. Both boards show play from left to right.'}
      </small>
      <div className="grid2">
        {['before', 'after'].map((side) => (
          <Diagram key={side} {...{ shot, side, tool, patch }} />
        ))}
      </div>
      <div className="scan-result">
        <b>
          {result.grade == null ? 'Ungraded' : pct(result.grade) + (shot.checked ? '' : ' preview')}
        </b>{' '}
        {result.why}
      </div>
      <label className="row">
        <input
          type="checkbox"
          disabled={!canCheck}
          checked={shot.checked}
          onChange={(e) => patch({ checked: e.target.checked })}
        />
        I checked both boards against the video
      </label>
      <label className="row">
        <input
          type="checkbox"
          disabled={!shot.checked || countHouse(shot.after) == null}
          checked={shot.final}
          onChange={(e) => change({ ...shot, final: e.target.checked })}
        />
        Final board · count this end
      </label>
    </div>
  )
}

export default function Overhead({ game, preset, canInspect, close, created, download }) {
  const config = game?.config
  const initial = preset || config
  const [link, setLink] = useState(urlFor(initial?.video)),
    [start, setStart] = useState(time(initial?.start || 0)),
    [end, setEnd] = useState(initial?.end ? time(initial.end) : '')
  const [title, setTitle] = useState(game?.title ? game.title + ' · Overhead' : ''),
    [ends, setEnds] = useState(config?.ends || 8)
  const [info, setInfo] = useState(null)
  const [inspecting, setInspecting] = useState('')
  const [sample, setSample] = useState('')
  const [firstEnd, setFirstEnd] = useState(1)
  const [draftVideo, bindVideo] = useState(null)
  const [source, setSource] = useState(null),
    [ready, setReady] = useState(false),
    [running, setRunning] = useState(false)
  const [rows, setRows] = useState([]),
    [current, select] = useState(null),
    [status, setStatus] = useState(''),
    [error, fail] = useState(''),
    [saving, busy] = useState(false)
  const [cal, setCal] = useState(null),
    [reading, read] = useState(null)
  const stats = useRef(null)
  if (!stats.current) stats.current = scanStats()
  const frame = useRef(),
    container = useRef(),
    file = useRef(),
    player = useRef(),
    operation = useRef(),
    preview = useRef(),
    cameras = useRef(defaultCameras)
  const localPicker = useRef(),
    draftPicker = useRef(),
    latest = useRef(rows)
  function update(items) {
    latest.current = items
    setRows(items)
  }
  const clock = () => file.current?.currentTime ?? player.current?.getCurrentTime?.()
  const duration = () => file.current?.duration || player.current?.getDuration?.()
  function stop(message = 'Scan stopped.') {
    operation.current?.abort()
    operation.current = null
    setRunning(false)
    setCal(null)
    setStatus(message)
  }
  function exit() {
    if (
      rows.length &&
      !confirm('Close and discard this draft? Download it first to keep your work.')
    )
      return
    stop()
    close()
  }
  function load(blob) {
    try {
      const video = link.trim() ? videoId(link) : null
      if (!blob && !video) throw Error('Enter a YouTube link or select a local recording.')
      const from = seconds(start),
        to = end ? seconds(end) : null
      if (from >= 86400 || (to != null && (to <= from || to > 86400)))
        throw Error('Check your scan range.')
      if (draftVideo && draftVideo !== video) throw Error('The draft belongs to another video.')
      fail('')
      setStatus('')
      read(null)
      setSource({ video, blob, from, to })
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    if (!source) return
    let gone = false,
      p,
      url
    const onError = () => {
      if (!gone) {
        stop('')
        fail('Player unavailable. Check embedding permissions or use a club recording.')
      }
    }
    if (source.blob) {
      url = URL.createObjectURL(source.blob)
      file.current.src = url
    } else {
      const el = document.createElement('div')
      frame.current.replaceChildren(el)
      yt()
        .then((YT) => {
          if (gone) return
          p = new YT.Player(el, {
            videoId: source.video,
            playerVars: { playsinline: 1, rel: 0, start: source.from, origin: location.origin },
            events: {
              onReady: () => {
                if (!gone) {
                  player.current = p
                  p.seekTo(source.from, true)
                  setReady(true)
                }
              },
              onError,
              onStateChange: (e) => {
                if (!gone && e.data === 0) stop('Playback ended.')
              },
            },
          })
        })
        .catch(onError)
    }
    return () => {
      gone = true
      operation.current?.abort()
      player.current = null
      p?.destroy()
      if (url) URL.revokeObjectURL(url)
    }
  }, [source])

  const samples =
    config?.video && link === urlFor(config.video) && !rows.length
      ? game.ends.flatMap((e) => e.shots).filter((s) => s.rock && !s.provisional)
      : []
  function setRange(value) {
    setSample(value)
    const s = samples.find((s) => String(s.seq) === value)
    setFirstEnd(s?.end || 1)
    setStart(time(s ? Math.max(config.start, Math.floor(s.at) - 27) : config.start))
    setEnd(time(s ? Math.min(config.end, Math.ceil(s.at) + 35) : config.end))
    setTitle(game.title + (s ? ' · E' + s.end + ' R' + s.rock : ' · Overhead'))
  }
  function restoreDraft(d) {
    setInfo(null)
    setTitle(d.title.slice(0, 150))
    setLink(urlFor(d.video))
    bindVideo(d.video)
    setStart(time(d.start))
    setEnd(time(d.end))
    setEnds(d.ends)
    setFirstEnd(d.rows[0].end)
    update(d.rows)
    select(d.rows[0].arrival)
    fail('')
    setStatus('Draft ready. Load the same video to continue.')
  }
  async function restore(f) {
    if (!f) return
    try {
      if (f.size > 600000) throw Error()
      const d = draftSchema.parse(JSON.parse(await f.text()))
      restoreDraft(d)
    } catch {
      fail('Choose an Overhead scan draft JSON file.')
    }
  }
  const shot = rows.find((s) => s.arrival === current)
  const numbered =
    shot && rows.some((s) => s.end === shot.end && !s.rock) && numberFullEnd(rows, shot.end)
  const savedRows =
    config?.quality === 'Overhead'
      ? game.ends.flatMap((e) => e.shots.map((s) => s.overhead).filter(Boolean))
      : []
  function insert(data, automatic = false) {
    const all = latest.current
    if (all.length >= 192) return stop('Draft full. Check for duplicate shots.')
    if (all.some((s) => Math.abs(s.arrival - data.arrival) < 6)) return
    const prev = all.findLast((s) => s.arrival < data.arrival)
    const n = prev ? Math.min(12, prev.end + Number(prev.direction !== data.direction)) : firstEnd
    const row = {
      ...data,
      end: n,
      rock: null,
      checked: false,
      call: null,
      target: null,
      final: false,
    }
    if (automatic) stats.current.detected(data)
    update([...all, row].sort((a, b) => a.arrival - b.arrival))
    select(row.arrival)
  }
  function manual() {
    const arrival = clock()
    if (
      !Number.isFinite(arrival) ||
      arrival < source.from ||
      (arrival > source.to && source.to != null)
    )
      return fail('Move playback within the scan range.')
    if (rows.some((s) => Math.abs(s.arrival - arrival) < 6))
      return fail('There is already a detection within six seconds.')
    fail('')
    const prev = rows.findLast((s) => s.arrival < arrival)
    insert({
      arrival: round(arrival),
      color: prev?.color === 'Red' ? 'Yellow' : 'Red',
      direction: prev?.direction || 'Home',
      before: prev?.after || null,
      after: null,
    })
  }
  async function run() {
    const control = new AbortController()
    operation.current = control
    fail('')
    setRunning(true)
    read(null)
    setStatus('Start playback and keep the full player visible.')
    try {
      if (file.current) await file.current.play()
      if (control.signal.aborted) return
      await scanPlayback({
        element: container.current,
        local: file.current,
        signal: control.signal,
        clock,
        playing: () =>
          file.current
            ? !file.current.paused && !file.current.seeking
            : player.current?.getPlayerState() === 1,
        stop,
        preview,
        cameras,
        from: source.from,
        until: source.to ?? Infinity,
        report: (t, boards) => {
          stats.current.frame(t, !!boards)
          read({ t, boards })
          setStatus('')
        },
        detected: (r) => {
          insert(r, true)
        },
      })
    } catch (err) {
      if (!control.signal.aborted) {
        stop('')
        fail(
          err.name === 'NotAllowedError' ? 'Sharing was declined. No video captured.' : err.message,
        )
      }
    }
  }
  function calibrate(e) {
    if (!cal) return
    const r = e.currentTarget.getBoundingClientRect()
    const point = {
      x: Math.round(((e.clientX - r.left) * width) / r.width),
      y: Math.round(((e.clientY - r.top) * height) / r.height),
    }
    const i = cal.index
    if (Number(point.x >= width / 2) !== i) return fail('Click within the selected camera.')
    fail('')
    if (!cal.center) return setCal({ index: i, center: point })
    const radius = distance(point, cal.center)
    if (radius < 70 || radius > 200)
      return fail('Choose a point on the outer edge of the 12-foot ring.')
    cameras.current = cameras.current.map((c, j) => (i === j ? { ...cal.center, r: radius } : c))
    setCal(null)
  }
  const sameGame =
    source?.video &&
    source.video === config?.video &&
    source.from < config.end &&
    (source.to ?? Infinity) > config.start
  const linkedSheet = preset && source?.video === preset.video ? preset.sheet : 1
  const draft = source && {
    title: title.trim().slice(0, 150) || 'Overhead scan',
    video: source.video,
    ends,
    sheet: info?.sheet ?? (sameGame ? config.sheet || 1 : linkedSheet),
    red: sameGame ? config.red || 'Red' : 'Red',
    yellow: sameGame ? config.yellow || 'Yellow' : 'Yellow',
    start: source.from,
    end: source.to || Math.ceil(duration() || rows.at(-1)?.arrival + 10 || 0),
    rows,
  }
  const coverage = stats.current.summary()
  function downloadDraft() {
    download(
      'overhead-draft.json',
      JSON.stringify({ ...draft, scan: coverage }),
      'application/json',
    )
  }
  const problem = source && rows.length ? validateDraft(draft) : ''
  async function save() {
    busy(true)
    fail('')
    try {
      const data = await api('overhead', 'POST', draft)
      created(data.id)
    } catch (e) {
      fail(e.message)
      busy(false)
    }
  }
  const scores = rows.filter((s) => s.final).map((r) => ({ end: r.end, n: countHouse(r.after) }))
  const sum = (team) => scores.reduce((v, s) => v + Math.max(0, team === 'Red' ? s.n : -s.n), 0)
  return (
    <Modal title="Overhead scan" close={exit}>
      <div className="scanner">
        <div className="spread wrap">
          <div className="row">
            <span className="chip">Beta</span>
            <b>Local processing · 0 model calls</b>
          </div>
          {source && (
            <button
              disabled={running || saving}
              onClick={() => {
                if (rows.length && !confirm('Discard this draft and change video?')) return
                stats.current = scanStats()
                setSource(null)
                bindVideo(null)
                setReady(false)
                update([])
                select(null)
                setStatus('')
                fail('')
              }}
            >
              Change video
            </button>
          )}
        </div>
        {!source ? (
          <fieldset className="scan-start" disabled={!!inspecting}>
            <p>
              Track red and yellow handles in the two lower cameras of a four-view club stream.
              Review each board before counting points or grading a call.
            </p>
            {preset &&
              link === urlFor(preset.video) &&
              !rows.length &&
              start === time(preset.start) &&
              end === time(preset.end) && (
                <div className="notice">
                  Sheet {preset.sheet} · {start} – {end} is ready. Choose <b>Load player</b> for
                  this range.
                </div>
              )}
            {!!savedRows.length && !rows.length && (
              <button
                onClick={() =>
                  restoreDraft({ ...config, title: game.title + ' · Copy', rows: savedRows })
                }
              >
                Continue from saved boards in a new copy
              </button>
            )}
            <YouTubePicker
              optional
              value={link}
              onChange={(value) => {
                setLink(value)
                setInfo(null)
                if (!rows.length) {
                  setSample('')
                  setFirstEnd(1)
                  setStart('0:00:00')
                  setEnd('')
                  setTitle('')
                }
              }}
              canInspect={canInspect && !rows.length}
              info={info}
              start={start}
              end={end}
              busy={setInspecting}
              fail={fail}
              onPick={(data, range) => {
                setInfo(data)
                setSample('')
                setStart(time(range.start))
                setEnd(time(range.end))
                setFirstEnd(range.firstEnd ?? 1)
                setTitle((range.name || data.title) + ' · Overhead')
              }}
            />
            {inspecting && <small>{inspecting}</small>}
            {!!samples.length && (
              <label>
                Try a saved shot
                <select value={sample} onChange={(e) => setRange(e.target.value)}>
                  <option value="">Full saved game</option>
                  {samples.map((s) => (
                    <option value={s.seq} key={s.seq}>
                      E{s.end} · R{s.rock} · {s.team} · {s.called || 'Unknown call'}
                      {s.reviewed ? ' · Reviewed' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="scan-range">
              <label>
                Start
                <input value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label>
                Stop
                <input
                  placeholder="End of recording"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
              <label>
                First end
                <select
                  value={firstEnd}
                  onChange={(e) => setFirstEnd(+e.target.value)}
                  disabled={!!rows.length}
                >
                  {choices(12, 'End')}
                </select>
              </label>
            </div>
            <button className="primary full" onClick={() => load()}>
              <ScanLine />
              Load player
            </button>
            <small>
              Use footage you have permission to analyze. In desktop Chrome or Edge, choose this tab
              when prompted. Endwise reads only the player crop, with no audio. Frames stay on this
              device. Keep the player visible while playback runs.
            </small>
            <div className="row wrap">
              <button onClick={() => localPicker.current.click()}>Open local MP4</button>
              <button onClick={() => draftPicker.current.click()}>Load scan draft</button>
              <input
                type="file"
                hidden
                ref={localPicker}
                accept="video/mp4"
                onChange={(e) => {
                  const f = e.target.files[0]
                  if (f) load(f)
                  e.target.value = ''
                }}
              />
              <input
                type="file"
                hidden
                ref={draftPicker}
                accept=".json"
                onChange={(e) => {
                  restore(e.target.files[0])
                  e.target.value = ''
                }}
              />
            </div>
            <small>
              Local files stay on this computer. Clear the link for a standalone draft or supply a
              matching YouTube link with the same clock for club playback.
            </small>
          </fieldset>
        ) : (
          <>
            <div className="scan-workspace">
              <div className="scan-media">
                <div className="scan-player" ref={container}>
                  {source.blob ? (
                    <video
                      controls
                      muted
                      playsInline
                      ref={file}
                      onLoadedMetadata={(e) => {
                        if (source.from >= e.target.duration)
                          return fail('Scan start is beyond this recording.')
                        e.target.currentTime = source.from
                        setReady(true)
                      }}
                      onEnded={() => stop('Playback ended.')}
                      onError={() => fail('This browser could not decode the local recording.')}
                    />
                  ) : (
                    <div ref={frame} />
                  )}
                </div>
                <div className="spread wrap">
                  <div className="row">
                    {running ? (
                      <button onClick={() => stop()}>
                        <Square />
                        Stop scan
                      </button>
                    ) : (
                      <button className="primary" disabled={!ready || saving} onClick={run}>
                        <ScanLine />
                        {source.blob ? 'Start scan' : 'Share tab & scan'}
                      </button>
                    )}
                    <button disabled={!ready || running} onClick={manual}>
                      Add arrival here
                    </button>
                  </div>
                  <b>
                    {time(source.from)} – {source.to ? time(source.to) : 'end'}
                  </b>
                </div>
                {running && (
                  <div className="scan-preview">
                    <canvas
                      width={width}
                      height={height}
                      ref={preview}
                      onClick={calibrate}
                      className={cal ? 'calibrating' : ''}
                    />
                    <div className="spread wrap">
                      <div className="row">
                        {directions.map((name, i) => (
                          <button
                            key={name}
                            aria-pressed={cal?.index === i}
                            onClick={() => setCal(cal?.index === i ? null : { index: i })}
                          >
                            Align {name}
                          </button>
                        ))}
                      </div>
                      <small>
                        {reading && time(reading.t)} ·{' '}
                        {reading?.boards
                          ? reading.boards.map(countLabel).join(' / ')
                          : 'Waiting for ice'}
                      </small>
                    </div>
                    <small>
                      {cal
                        ? 'Click the ' +
                          directions[cal.index] +
                          ' ' +
                          (cal.center
                            ? 'outer edge of the 12-foot ring.'
                            : 'button center in the preview.')
                        : 'Cyan circles should follow the outer rings. Align before the first delivery.'}
                    </small>
                  </div>
                )}
                {!running && (
                  <small>
                    For a missed shot, pause as the stone approaches the house and add its arrival.
                    Replays use the opposite camera’s departure when available, otherwise about 18
                    seconds before arrival.
                  </small>
                )}
              </div>
              <div className="scan-review">
                <div className="scan-summary">
                  <div>
                    <small>Detections</small>
                    <b>{rows.length}</b>
                  </div>
                  <div>
                    <small>
                      {scores.length} {scores.length === 1 ? 'end' : 'ends'} counted
                    </small>
                    <b>{scores.length ? sum('Red') + ' – ' + sum('Yellow') : '—'}</b>
                  </div>
                  {teams.map((team) => {
                    const graded = rows
                      .filter((s) => s.color === team && s.checked)
                      .map((s) => evaluate(s).grade)
                      .filter(Number.isFinite)
                    return (
                      <div key={team}>
                        <small>
                          {team} · {graded.length}
                        </small>
                        <b>{pct(mean(graded))}</b>
                      </div>
                    )
                  })}
                </div>
                {coverage.frames > 0 && (
                  <small>
                    {coverage.sampledSeconds} seconds sampled · Possible ice in{' '}
                    {coverage.iceSeconds} s{' · '}
                    {coverage.detections.length} automatic detections
                  </small>
                )}
                {!rows.length ? (
                  <div className="scan-empty">
                    <ScanLine />
                    <h3>
                      {!running && coverage.frames
                        ? 'No deliveries detected'
                        : 'Waiting for a delivery'}
                    </h3>
                    {!running && coverage.frames > 0 && (
                      <button onClick={downloadDraft}>Download scan report</button>
                    )}
                    <p>
                      Play through the shot until the rocks settle. Check the shooting color, rock
                      number and call after scanning.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="scan-list">
                      {rows.map((r) => (
                        <button
                          key={r.arrival}
                          aria-pressed={current === r.arrival}
                          onClick={() => select(r.arrival)}
                        >
                          <Dot team={r.color} />E{r.end} · {r.rock ? 'R' + r.rock : '?'}
                          <span>{time(r.arrival)}</span>
                          <span>{r.call || r.direction}</span>
                          {r.checked ? <Check /> : '·'}
                        </button>
                      ))}
                    </div>
                    {shot && !running && (
                      <ShotEditor
                        key={current}
                        shot={shot}
                        hint={
                          sameGame && config.quality !== 'Overhead' && referenceShot(game, shot)
                        }
                        number={numbered ? () => update(numbered) : null}
                        change={(v) => update(rows.map((r) => (r === shot ? v : r)))}
                        remove={() => {
                          const left = rows.filter((r) => r !== shot)
                          update(left)
                          select(left.at(-1)?.arrival)
                        }}
                        replay={() => {
                          const t = Math.max(
                            source.from,
                            shot.departure != null ? shot.departure - 3 : shot.arrival - 18,
                          )
                          if (file.current) {
                            file.current.currentTime = t
                            file.current.play().catch(() => fail('Press play to resume.'))
                          } else {
                            player.current?.seekTo(t, true)
                            player.current?.playVideo()
                          }
                        }}
                      />
                    )}
                  </>
                )}
              </div>
            </div>
            {rows.length > 0 && !running && (
              <>
                <div className="scan-save">
                  <input
                    aria-label="Scan game title"
                    placeholder="Game title"
                    maxLength={150}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <select
                    aria-label="Scheduled ends"
                    value={ends}
                    onChange={(e) => setEnds(+e.target.value)}
                  >
                    {choices(12, 'Ends ·')}
                  </select>
                  <button onClick={downloadDraft}>Download draft</button>
                  <button
                    className="primary"
                    disabled={saving || !!problem || !source.video}
                    onClick={save}
                  >
                    Save new game
                  </button>
                </div>
                <small>
                  {problem ||
                    (!source.video
                      ? 'Download this local draft to continue later. Club playback requires a matching YouTube link.'
                      : 'Only shot data and the video link are saved. Unchecked shots stay ungraded. Unconfirmed end scores stay unknown.')}
                </small>
              </>
            )}
            <details>
              <summary>How scoring and accuracy work</summary>
              <small>
                Count stones touching the 12-foot circle that beat the nearest opponent. Close
                measurements need manual scoring in Fix end. Check for cropped rings, hidden stones
                and early clearing. The counters show only ends you mark final.
              </small>
              <small>
                Use the intended call from the setup. Draws and guards score 100, 75, 50 or 25
                within 1, 2, 3 or 4 feet of the target, then 0. Draws must be in the house and
                guards in front, outside it. A takeout needs one opponent removed. A double earns
                half for one. A hit and stay or peel earns half for removal with the wrong shooter
                outcome. For hits, confirm that missing stones actually left play. Unknown calls and
                ambiguous outcomes are excluded.
              </small>
            </details>
          </>
        )}
        {status && <small role="status">{status}</small>}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
      </div>
    </Modal>
  )
}
