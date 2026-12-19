import { defaultProfile, profileLabel } from '../shared/models'
import React, { useState, useEffect, useRef } from 'react'
import { Video, ArrowRight, Search, ChevronDown, RefreshCw, Info } from 'lucide-react'
import { Modal, api, Choose, Dot, ErrorLine, result } from './common'
import { videoId, time, seconds, teams, quickLimit } from '../shared/curling'
async function uploadRecording(file, auth, upload, set) {
  if (file.size > auth.maxBytes)
    throw Error('Maximum recording size is ' + auth.maxBytes / 1024 ** 3 + ' GB.')
  set('Preparing…')
  if (file !== upload.current.file) {
    const { id } = await api('uploads', 'POST', { size: file.size })
    upload.current = { file, id, offset: 0 }
  }
  const u = upload.current
  while (u.offset < file.size) {
    set('Uploading ' + Math.floor((100 * u.offset) / file.size) + '%')
    const res = await api(
      'uploads/' + u.id + '?offset=' + u.offset,
      'PUT',
      file.slice(u.offset, u.offset + 8 * 1024 ** 2),
    )
    u.offset = res.offset
  }
  return u.id
}

export function Analyze({ close, auth, created }) {
  const direct = auth.youtubeAnalysis && auth.inspect
  const [source, setSource] = useState(direct ? 'YouTube link' : 'Upload MP4'),
    [quality, qualitySet] = useState(direct ? 'Quick' : 'Fast'),
    [selection, setSelection] = useState(null),
    [info, inspectSet] = useState(null),
    [linked, setLinked] = useState(false),
    [start, startSet] = useState('0:00:00'),
    [end, endSet] = useState(''),
    [busy, set] = useState(''),
    [error, fail] = useState(''),
    [video, videoSet] = useState(''),
    [file, fileSet] = useState(null)
  const upload = useRef({})
  const youtube = source === 'YouTube link'
  const modelProfile = selection ?? defaultProfile(quality)
  const advanced = modelProfile === 'neon-astra'
  const label = profileLabel('neon-astra', youtube ? 'youtube' : 'mp4')
  const missing = !auth.analysis
    ? 'Set OPENAI_API_KEY for grading.'
    : youtube && !auth.youtubeAnalysis
      ? 'Set GEMINI_API_KEY for YouTube footage or select Upload MP4.'
      : youtube && !auth.inspect
        ? 'Set YOUTUBE_API_KEY to check the public video.'
        : !youtube && !file
          ? 'Choose an MP4 to enable Start analysis.'
          : ''
  async function inspect() {
    try {
      fail('')
      set('Inspecting…')
      const data = await api('inspect', 'POST', { video: videoId(video) })
      inspectSet(data)
      endSet(time(data.duration))
    } catch (e) {
      fail(e.message)
    } finally {
      set('')
    }
  }
  async function submit(e) {
    e.preventDefault()
    try {
      fail('')
      const form = Object.fromEntries(new FormData(e.target))
      const config = {
        ...form,
        video: youtube || linked ? videoId(video) : null,
        sheet: +form.sheet,
        ends: +form.ends,
        hammer: form.hammer || null,
        quality,
        modelProfile,
        start: seconds(start),
        end: end ? seconds(end) : null,
        date: info?.date,
      }
      if (config.end != null && config.end - config.start <= 20)
        throw Error('End must be more than 20 seconds after Start.')
      if (youtube) {
        set('Checking YouTube…')
        const { id } = await api('games', 'POST', { ...config, source: 'youtube' })
        created(id)
        return
      }
      const idUpload = await uploadRecording(file, auth, upload, set)
      set('Checking recording…')
      const { id } = await api('games', 'POST', { ...config, upload: idUpload })
      created(id)
    } catch (e) {
      fail(e.message)
    } finally {
      set('')
    }
  }
  return (
    <Modal title="Analyze game" close={() => !busy && close()}>
      <form onSubmit={submit}>
        <fieldset disabled={!!busy}>
          <div className="spread wrap">
            <strong>Video source</strong>
            <Choose
              items={['YouTube link', 'Upload MP4']}
              value={source}
              set={(v) => {
                if (v !== source) {
                  if (v === 'Upload MP4') setLinked(!!video.trim())
                  setSource(v)
                  qualitySet(v === 'YouTube link' ? 'Quick' : 'Fast')
                  fail('')
                }
              }}
            />
          </div>
          {!youtube && (
            <>
              <label>
                MP4 recording
                <input
                  type="file"
                  accept="video/mp4,.mp4"
                  required
                  onChange={(e) => fileSet(e.target.files[0])}
                />
              </label>
              <small>
                Play the recording privately in Endwise. Only silent frames go to OpenAI.
              </small>
              <label className="row">
                <input
                  type="checkbox"
                  checked={linked}
                  onChange={(ev) => {
                    setLinked(ev.target.checked)
                    if (!ev.target.checked) {
                      inspectSet(null)
                      videoSet('')
                      startSet('0:00:00')
                      endSet('')
                    }
                  }}
                />
                Use a matching YouTube link for playback
              </label>
            </>
          )}
          {(youtube || linked) && (
            <label>
              YouTube URL or video ID
              <div className="row">
                <div className="inputIcon">
                  <Video />
                  <input
                    value={video}
                    placeholder="Paste a YouTube link"
                    onChange={(e) => {
                      videoSet(e.target.value)
                      inspectSet(null)
                      startSet('0:00:00')
                      endSet('')
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && auth.inspect && video) {
                        e.preventDefault()
                        inspect()
                      }
                    }}
                    required
                  />
                </div>
                <button type="button" disabled={!auth.inspect || !video.trim()} onClick={inspect}>
                  <Search />
                  Inspect
                </button>
              </div>
            </label>
          )}
          {info && (
            <div className="notice">
              <strong>{info.title}</strong>
              <p>
                {info.channel} · {time(info.duration)}
              </p>
              <div className="row wrap">
                {info.chapters.map((c) => (
                  <button
                    type="button"
                    key={c.start}
                    aria-pressed={start === time(c.start) && end === time(c.end)}
                    onClick={() => {
                      startSet(time(c.start))
                      endSet(time(c.end))
                    }}
                  >
                    {time(c.start)} {c.name}
                  </button>
                ))}
                {!info.chapters.length && 'No chapter timestamps in description.'}
              </div>
            </div>
          )}
          <div className="grid2">
            <label>
              Start
              <input value={start} onChange={(e) => startSet(e.target.value)} required />
            </label>
            <label>
              End
              <input
                placeholder="End of recording"
                value={end}
                onChange={(e) => endSet(e.target.value)}
              />
            </label>
            <label>
              Scheduled ends
              <input type="number" name="ends" defaultValue="8" min="1" max="12" required />
            </label>
            <label>
              Sheet
              <input type="number" name="sheet" defaultValue="2" min="1" max="99" required />
            </label>
            <label>
              Game title
              <input name="title" placeholder="League game" maxLength="150" />
            </label>
            <label>
              First hammer
              <select name="hammer">
                <option value="">Detect</option>
                {teams.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Red team
              <input name="red" placeholder="Red" maxLength="80" />
            </label>
            <label>
              Yellow team
              <input name="yellow" placeholder="Yellow" maxLength="80" />
            </label>
          </div>
          <div className="spread">
            <strong>Quality</strong>
            <Choose
              items={youtube ? ['Quick', 'Fast', 'Standard'] : ['Fast', 'Standard']}
              value={quality}
              set={qualitySet}
            />
          </div>
          <div className="spread wrap">
            <strong>Models</strong>
            <Choose
              items={[label, 'Classic']}
              value={advanced ? label : 'Classic'}
              set={(v) => setSelection(v === 'Classic' ? 'classic' : 'neon-astra')}
            />
          </div>
          <small>
            {advanced
              ? youtube
                ? 'Gemini 4 Neon reads the YouTube footage. GPT-6.3 Astra grades shots and reviews strategy.'
                : 'GPT-6.3 Astra reviews silent frames from the MP4 and grades shots.'
              : youtube
                ? 'Gemini reads the selected YouTube range. OpenAI grades shots and reviews strategy.'
                : 'OpenAI analyzes silent frames from your upload.'}
            {advanced && ' These models may cost more per request.'}
          </small>
          <div className="notice">
            <Info />{' '}
            {quality === 'Quick'
              ? 'Video review with approximate timings. Partial clips can be reviewed and corrected. Player assignment requires a known rock number. Up to ' +
                quickLimit +
                ' model requests including retries.'
              : quality === 'Fast'
                ? 'Separate broom and execution checks. A full game can require hundreds of requests.'
                : 'More frames per delivery and an independent audit of uncertain grades. A full game can require hundreds of requests.'}{' '}
            API charges apply. Select a chapter to limit the range.
          </div>
          {missing && (
            <p role="status" className="error">
              {missing}
            </p>
          )}
          <ErrorLine error={error} />
          <button className="primary full" disabled={!!missing}>
            {busy || 'Start analysis'}
            <ArrowRight />
          </button>
        </fieldset>
      </form>
    </Modal>
  )
}
export function Fix({ g, end, close, action }) {
  const [num, set] = useState(end),
    e = g.ends.find((e) => e.number === num)
  const [grade, toggle] = useState(false),
    [broom, check] = useState(false),
    [force, list] = useState(''),
    [error, fail] = useState('')
  async function run(op, data) {
    try {
      await action(op, data)
      close()
    } catch (err) {
      fail(err.message)
    }
  }
  function repair(all) {
    const ends = force.trim() ? force.split(',').map(Number) : all ? [] : [num]
    run('repair', { ends, mode: grade ? 'grade' : 'align', broom })
  }
  return (
    <Modal title="Fix end" close={close}>
      <select aria-label="End" value={num} onChange={(x) => set(+x.target.value)}>
        {g.ends.map((x) => (
          <option key={x.number} value={x.number}>
            End {x.number}
          </option>
        ))}
      </select>
      <form
        key={num}
        onSubmit={(ev) => {
          ev.preventDefault()
          const d = Object.fromEntries(new FormData(ev.target))
          run('fix', {
            number: num,
            hammer: d.hammer || null,
            points: d.points === '' ? null : +d.points,
            shift: +d.shift,
            direction: d.direction || null,
          })
        }}
      >
        <div className="grid2">
          <label>
            Hammer
            <select name="hammer" defaultValue={e.hammerOverride || ''}>
              <option value="">Auto {e.hammer && !e.hammerOverride ? '· ' + e.hammer : ''}</option>
              <option>Red</option>
              <option>Yellow</option>
            </select>
          </label>
          <label>
            End result
            <select name="points" defaultValue={e.points ?? ''}>
              <option value="">Unknown</option>
              {Array.from({ length: 17 }, (_, i) => (
                <option key={i} value={i - 8}>
                  {result(i - 8)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Target house
          <select name="direction" defaultValue={e.direction || ''}>
            <option value="">Unknown</option>
            <option>Home</option>
            <option>Away</option>
          </select>
        </label>
        <label>
          Shift slots
          <input type="number" name="shift" min="-15" max="15" defaultValue={e.shift || 0} required />
        </label>
        <div className="row wrap">
          {e.shots.some((s) => s.color)
            ? e.shots.map((s) => (
                <span key={s.at} className="chip">
                  <Dot team={s.color} />
                  {s.rock}
                </span>
              ))
            : 'No observed color stored'}
        </div>
        <small>
          {g.imported
            ? 'Changes update the score and hammer. Original probabilities and imported call ratings are preserved.'
            : 'Saving updates later scores, hammer and WP, and clears the previous strategy review.'}
        </small>
        <button className="primary full">Save corrections</button>
      </form>
      {!g.imported && !['Quick', 'Overhead'].includes(g.config.quality) && (
        <details>
          <summary>Repair with AI</summary>
          <p>Uses saved corrections and cached scans. New calls may incur charges.</p>
          <label>
            <input type="checkbox" checked={grade} onChange={() => toggle(!grade)} />
            Only re-grade
          </label>
          <label>
            <input type="checkbox" checked={broom} onChange={() => check(!broom)} />
            Re-check broom calls
          </label>
          <label>
            Force specific ends
            <input
              placeholder="Optional, e.g. 2, 5"
              value={force}
              onChange={(ev) => list(ev.target.value)}
            />
          </label>
          <div className="row">
            <button onClick={() => repair(false)}>
              <RefreshCw />
              {force ? 'Repair selected' : 'Re-align end'}
            </button>
            <button disabled={!!force} onClick={() => repair(true)}>
              All ends
            </button>
          </div>
        </details>
      )}
      <ErrorLine error={error} />
    </Modal>
  )
}
export function AttachRecording({ game, revision, auth, attach, close }) {
  const [file, setFile] = useState(null)
  const [busy, set] = useState('')
  const [error, fail] = useState('')
  const [stream, setStream] = useState(time(game.config.start))
  const [recording, setRecording] = useState(time(game.config.start))
  const upload = useRef({})
  async function submit(ev) {
    ev.preventDefault()
    try {
      fail('')
      const streamTime = seconds(stream)
      const fileTime = seconds(recording)
      const id = await uploadRecording(file, auth, upload, set)
      set('Checking recording…')
      await attach({ revision, upload: id, streamTime, fileTime })
      close()
    } catch (err) {
      fail(err.message)
    } finally {
      set('')
    }
  }
  return (
    <Modal title="Continue with MP4" close={() => !busy && close()}>
      <form onSubmit={submit}>
        <fieldset disabled={!!busy}>
          <p>
            Use the same game and camera layout. The recording replaces YouTube playback for the
            club. Saved shots and grades stay in place.
          </p>
          <label>
            MP4 recording
            <input
              type="file"
              accept="video/mp4,.mp4"
              required
              onChange={(ev) => setFile(ev.target.files[0])}
            />
          </label>
          <strong>Match one moment in both recordings</strong>
          <small>
            Use equal times for a full copy. If the file begins at the start of the selected draw,
            set MP4 time to 0:00:00. The file must cover every end without cuts.
          </small>
          <div className="grid2">
            <label>
              Original stream time
              <input value={stream} onChange={(ev) => setStream(ev.target.value)} required />
            </label>
            <label>
              MP4 time
              <input value={recording} onChange={(ev) => setRecording(ev.target.value)} required />
            </label>
          </div>
          <small>
            No analysis starts until you choose Resume. Remaining video checks and grades will use
            OpenAI.
          </small>
          <ErrorLine error={error} />
          <button className="primary" disabled={!file || !!busy}>
            {busy || 'Attach recording'}
          </button>
        </fieldset>
      </form>
    </Modal>
  )
}

export function Job({ job, action, game, attach }) {
  const [show, toggle] = useState(false)
  const running = job.status === 'running',
    done = job.status === 'completed'
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  const elapsed = Math.floor(
    (job.elapsed || 0) + (running && job.startedAt ? Math.max(0, now - job.startedAt) / 1000 : 0),
  )
  return (
    <section className={'panel job ' + job.status}>
      <div className="spread wrap">
        <div>
          <strong>
            {running && <i className="pulse" />}
            {running ? job.stage : done ? 'Complete' : job.kind + ' · ' + job.status} ·{' '}
            {Math.round(job.progress * 100)}%
          </strong>{' '}
          · {job.message}
          <small>
            {game.summary?.graded || 0}/{game.summary?.total || 0} graded ·{' '}
            {elapsed > 0 && time(elapsed) + ' · '}
            {job.stats.calls}
            {job.stats.limit ? ' / ' + job.stats.limit : ''} calls ·{' '}
            {job.stats.tokens.toLocaleString()} reported tokens · {job.stats.hits} cached
          </small>
          {show &&
            job.stats.byModel?.map((m) => (
              <small key={m.model}>
                {m.model} · {m.input.toLocaleString()} input · {m.output.toLocaleString()} output tokens
              </small>
            ))}
        </div>
        <div className="row">
          {attach && (
            <button className="primary" onClick={attach}>
              Continue with MP4
            </button>
          )}
          <button onClick={() => toggle(!show)}>
            Log
            <ChevronDown />
          </button>
          {!done && !(job.stats.calls >= job.stats.limit && !running) && (
            <button onClick={() => action(running ? 'cancel' : 'resume')}>
              {running ? 'Cancel' : 'Resume'}
            </button>
          )}
          {!running && <button onClick={() => action('dismiss')}>Dismiss</button>}
        </div>
      </div>
      <progress value={job.progress} max="1" />
      {show && !!Object.keys(job.stats.stages || {}).length && (
        <details open>
          <summary>Usage by task · tracked requests only</summary>
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Requests</th>
                <th>Tokens reported</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(job.stats.stages).map(([key, stage]) => (
                <tr key={key}>
                  <td>{key.replaceAll('_', ' ')}</td>
                  <td>{stage.calls}</td>
                  <td>{stage.tokens.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      {show && <pre>{job.log.join('\n')}</pre>}
    </section>
  )
}

export function Delivery({ g, shot, selected, close, save }) {
  const [n, set] = useState(shot.end || selected?.end || g.ends[0]?.number || 1),
    [error, fail] = useState(''),
    [busy, working] = useState(false)
  const end = g.ends.find((e) => e.number === n) || { shots: [] }
  async function submit(ev) {
    ev.preventDefault()
    const d = Object.fromEntries(new FormData(ev.target))
    try {
      working(true)
      await save({
        ...d,
        number: n,
        previous: shot.at ?? null,
        direction: d.direction || null,
        at: seconds(d.at),
        rock: +d.rock,
        grade: d.grade === '' ? null : +d.grade,
        hog: d.hog ? +d.hog : null,
        back: d.back ? +d.back : null,
      })
      close()
    } catch (e) {
      fail(e.message)
    } finally {
      working(false)
    }
  }
  return (
    <Modal title={shot.at != null ? 'Confirm delivery' : 'Add delivery'} close={close}>
      <p>
        This updates the shared game and clears any generated decision review. Confirm the rock number
        against the recording first.
      </p>
      <form onSubmit={submit}>
        <div className="grid2">
          <label>
            End
            <select value={n} onChange={(ev) => set(+ev.target.value)} disabled={shot.at != null}>
              {Array.from({ length: g.config.ends }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label>
            Rock number
            <select key={n} name="rock" defaultValue={shot.rock ?? ''} required>
              <option value="">Select rock</option>
              {Array.from({ length: 16 }, (_, i) => i + 1).map((r) => (
                <option key={r} disabled={end.shots.some((s) => s.at !== shot.at && s.rock === r)}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label>
            Stone color
            <select name="color" defaultValue={shot.color || ''} required>
              <option value="">Choose</option>
              <option>Red</option>
              <option>Yellow</option>
            </select>
          </label>
          <label>
            End target
            <select key={'side' + n} name="direction" defaultValue={end.direction || ''}>
              <option value="">Unknown</option>
              <option>Home</option>
              <option>Away</option>
            </select>
          </label>
          <label>
            Delivery time
            <input
              name="at"
              defaultValue={shot.at != null ? time(shot.at) : ''}
              placeholder="h:mm:ss"
              required
            />
          </label>
          <label>
            Grade
            <select name="grade" defaultValue={shot.grade ?? ''}>
              <option value="">Ungraded</option>
              {[0, 25, 50, 75, 100].map((r) => (
                <option value={r} key={r}>
                  {r}%
                </option>
              ))}
            </select>
          </label>
          <label>
            Called shot
            <input name="called" defaultValue={shot.called} required />
          </label>
          <label>
            Actual result
            <input name="actual" defaultValue={shot.actual} required />
          </label>
          <label>
            Back to hog (s)
            <input type="number" min=".1" step=".1" name="back" defaultValue={shot.back} />
          </label>
          <label>
            Hog to hog (s)
            <input type="number" min=".1" step=".1" name="hog" defaultValue={shot.hog} />
          </label>
        </div>
        <small>
          {end.hammer ? end.hammer + ' has hammer.' : 'Hammer unknown.'} Leave unmeasured timings empty.
        </small>
        <ErrorLine error={error} />
        <button className="primary" disabled={busy}>
          Save delivery
        </button>
      </form>
    </Modal>
  )
}
