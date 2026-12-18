import React, { useState, useRef } from 'react'
import { Video, ArrowRight, Search, ChevronDown, RefreshCw, Info } from 'lucide-react'
import { Modal, api, Choose, Dot, ErrorLine, result } from './common'
import { videoId, time, seconds, teams } from '../shared/curling'
export function Analyze({ close, auth, created }) {
  const [quality, qualitySet] = useState('Standard'),
    [info, inspectSet] = useState(null),
    [start, startSet] = useState('0:00:00'),
    [end, endSet] = useState(''),
    [busy, set] = useState(''),
    [error, fail] = useState(''),
    [video, videoSet] = useState(''),
    [file, fileSet] = useState(null)
  const upload = useRef({})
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
        video: videoId(video),
        sheet: +form.sheet,
        ends: +form.ends,
        hammer: form.hammer || null,
        quality,
        start: seconds(start),
        end: end ? seconds(end) : null,
        date: info?.date,
      }
      if (config.end != null && config.end - config.start <= 20)
        throw Error('End must be more than 20 seconds after Start.')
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
      set('Checking recording…')
      const { id } = await api('games', 'POST', { ...config, upload: u.id })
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
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      inspect()
                    }
                  }}
                  required
                />
              </div>
              <button type="button" onClick={inspect}>
                <Search />
                Inspect
              </button>
            </div>
          </label>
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
          <label>
            Matching MP4 recording
            <input
              type="file"
              accept="video/mp4,.mp4"
              required
              onChange={(e) => fileSet(e.target.files[0])}
            />
          </label>
          <small>
            Use the same timeline as YouTube. Only silent frames are sent to OpenAI. Upload recordings
            you have permission to share.
          </small>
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
            <Choose items={['Standard', 'Fast']} value={quality} set={qualitySet} />
          </div>
          <small>
            {quality === 'Standard'
              ? 'Higher frame rates, cross-model audit and tie-breakers.'
              : 'Lower frame rates without an audit.'}{' '}
            4-quadrant split (TL/TR angled, BL/BR overhead) · Results stream in live · Club League WP
          </small>
          <div className="notice">
            <Info /> Full games can take hours and incur substantial OpenAI charges. Test a short range
            first.
          </div>
          {!auth.analysis && (
            <p className="error">The administrator must set OPENAI_API_KEY to start analysis.</p>
          )}
          <ErrorLine error={error} />
          <button className="primary full" disabled={!auth.analysis || !file}>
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
          Saving updates later scores, hammer and WP, and clears the previous strategy review.
        </small>
        <button className="primary full">Save corrections</button>
      </form>
      <details>
        <summary>Repair with OpenAI</summary>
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
      <ErrorLine error={error} />
    </Modal>
  )
}
export function Job({ job, action }) {
  const [show, toggle] = useState(false)
  const running = job.status === 'running',
    done = job.status === 'completed'
  return (
    <section className="panel job">
      <div className="spread wrap">
        <div>
          <strong>
            {running && <i className="pulse" />}
            {running ? job.stage : job.kind + ' · ' + job.status}
          </strong>{' '}
          · {job.message}
          <small>
            {job.stats.calls} calls · {job.stats.tokens.toLocaleString()} tokens · {job.stats.hits}{' '}
            cached
          </small>
        </div>
        <div className="row">
          <button onClick={() => toggle(!show)}>
            Log
            <ChevronDown />
          </button>
          {!done && (
            <button onClick={() => action(running ? 'cancel' : 'resume')}>
              {running ? 'Cancel' : 'Resume'}
            </button>
          )}
          {!running && <button onClick={() => action('dismiss')}>Dismiss</button>}
        </div>
      </div>
      <progress value={job.progress} max="1" />
      {show && <pre>{job.log.join('\n')}</pre>}
    </section>
  )
}
