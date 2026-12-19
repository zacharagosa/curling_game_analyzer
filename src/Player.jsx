import React, { useEffect, useState, useRef } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  ExternalLink,
  RotateCcw,
  RotateCw,
  Maximize,
  Check,
  SlidersHorizontal,
  TriangleAlert,
  Info,
} from 'lucide-react'
import { usePref, Choose, Dot, wp, delta, pct, split, cls } from './common'
import { verdict, time, replayCue } from '../shared/curling'
let youtube
export function yt() {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (!youtube)
    youtube = new Promise((ok, fail) => {
      window.onYouTubeIframeAPIReady = () => ok(window.YT)
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.onerror = () => {
        youtube = null
        fail()
      }
      document.head.append(script)
    })
  return youtube
}
const views = ['All 4', 'Delivery', 'House OH', 'Broom Cam']
function cameras(direction) {
  return direction === 'Home'
    ? ['', 'TR', 'BL', 'TL']
    : direction === 'Away'
      ? ['', 'TL', 'BR', 'TR']
      : ['', '', '', '']
}
function Measure({ getTime, change, locked }) {
  const [marks, set] = useState({}),
    [msg, notify] = useState('')
  const names = ['Back line', 'Near hog', 'Far hog']
  function mark(i) {
    const at = getTime()
    if (!Number.isFinite(at)) return notify('Wait for the video to load.')
    set({ ...marks, [i]: at })
    notify('')
  }
  const duration = (i) =>
    marks[i] != null && marks[i + 1] != null ? Math.round(10 * (marks[i + 1] - marks[i])) / 10 : null
  const back = duration(0),
    hog = duration(1)
  const invalid = (back != null && (back <= 0 || back > 30)) || (hog != null && (hog <= 0 || hog > 60))
  return (
    <details className="measure">
      <summary>Measure splits from video</summary>
      <small>
        Pause as the same edge of the stone crosses each line, then mark the video time. Playback speed
        does not change the measured interval.
      </small>
      <div className="row wrap">
        {names.map((name, i) => (
          <button key={name} onClick={() => mark(i)}>
            {name} {marks[i] != null && time(marks[i]) + '.' + Math.floor((marks[i] % 1) * 10)}
          </button>
        ))}
      </div>
      <div className="spread wrap">
        <span>
          Back → Hog <b>{split(back)}</b> · Hog → Hog <b>{split(hog)}</b>
        </span>
        <div className="row">
          <button
            onClick={() => {
              set({})
              notify('')
            }}
          >
            Clear marks
          </button>
          <button
            className="primary"
            disabled={locked || invalid || (back == null && hog == null)}
            onClick={() => {
              const changeSet = {}
              if (back != null) changeSet.back = back
              if (hog != null) changeSet.hog = hog
              change(changeSet)
              notify('Saved locally. The original splits are in the shot details.')
            }}
          >
            Apply timing
          </button>
        </div>
      </div>
      <small role="status">{invalid ? 'Check the order and spacing of the marks.' : msg}</small>
    </details>
  )
}
export function Player({ s, g, step, offline, change, locked, selection, customStart }) {
  const [speed, setSpeed] = usePref('speed', 1),
    [view, zoom] = usePref('zoom', 'All 4'),
    [startAt, setStartAt] = usePref('replayView', 'Delivery')
  const selected = s ? replayCue(g.config, s, startAt) : g.config.start
  const offset = g.config.mediaOffset || 0
  const [useUpload, useLocal] = useState(false),
    [error, fail] = useState(false),
    [playing, play] = useState(false),
    [clock, setClock] = useState(selected),
    [linkAt, setLinkAt] = useState(selected),
    [targetSide, setTargetSide] = usePref('target:' + g.id, {})
  const frame = useRef(),
    media = useRef(),
    player = useRef(),
    target = useRef(selected)
  const local = useUpload || !g.config.video
  useEffect(() => {
    fail(false)
    play(false)
  }, [local])
  const side = s?.direction || targetSide[s?.end]
  const corner = cameras(side)[views.indexOf(view)]
  function jump(at) {
    target.current = Math.max(g.config.start, Math.min(g.config.end, at))
    setClock(target.current)
    setLinkAt(Math.floor(target.current))
    if (local && media.current) media.current.currentTime = target.current - offset
    else player.current?.seekTo(target.current, true)
  }
  function position() {
    if (!local) return player.current?.getCurrentTime?.()
    const now = media.current?.currentTime
    return Number.isFinite(now) ? now + offset : undefined
  }
  const skip = (n) => jump((position() ?? target.current) + n)
  function toggle() {
    if (local) {
      if (playing) media.current?.pause()
      else media.current?.play().catch(() => fail(true))
    } else if (playing) player.current?.pauseVideo()
    else player.current?.playVideo()
  }
  useEffect(() => {
    if (!s || local) return
    let gone = false,
      p
    const timer = setTimeout(() => {
      if (!gone && !player.current) fail(true)
    }, 12000)
    const el = document.createElement('div')
    frame.current.replaceChildren(el)
    yt()
      .then((YT) => {
        if (gone) return
        p = new YT.Player(el, {
          videoId: g.config.video,
          playerVars: {
            playsinline: 1,
            rel: 0,
            start: Math.floor(target.current),
            origin: location.origin,
          },
          events: {
            onReady: () => {
              if (gone) return
              player.current = p
              p.seekTo(target.current, true)
              p.setPlaybackRate(speed)
            },
            onStateChange: (e) => play(e.data === 1),
            onError: () => {
              if (!gone) fail(true)
            },
          },
        })
      })
      .catch(() => {
        if (!gone) fail(true)
      })
    return () => {
      gone = true
      clearTimeout(timer)
      player.current = null
      p?.destroy()
    }
  }, [g.id, local, !!s])
  useEffect(() => {
    if (s) jump(selected)
  }, [s?.at, s?.marker, selected, local, selection])
  useEffect(() => {
    const timer = setInterval(() => {
      const now = position()
      if (Number.isFinite(now)) setClock(Math.floor(now))
    }, 400)
    return () => clearInterval(timer)
  }, [local, offset])
  useEffect(() => {
    if (media.current) media.current.playbackRate = speed
    player.current?.setPlaybackRate(speed)
  }, [speed, local])
  useEffect(() => {
    function key(e) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
        document.querySelector('dialog[open]')
      )
        return
      const k = e.key.toLowerCase()
      if (k === ' ' && e.target.closest('button,summary,a')) return
      const fn = {
        j: () => step(1),
        arrowdown: () => step(1),
        k: () => step(-1),
        arrowup: () => step(-1),
        ' ': toggle,
        arrowleft: () => skip(e.shiftKey ? -1 : -5),
        arrowright: () => skip(e.shiftKey ? 1 : 5),
        b: () => jump(replayCue(g.config, s, 'Broom')),
        d: () => jump(replayCue(g.config, s)),
        h: () => jump(replayCue(g.config, s, 'House')),
        escape: () => zoom(views[0]),
      }[k]
      if (fn) {
        e.preventDefault()
        fn()
      }
      if (['1', '2', '3', '4'].includes(k)) zoom(views[+k - 1])
    }
    if (s) window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!s) return null
  if (!g.config.video && (offline || !g.config.upload))
    return (
      <section className="panel block">
        Open the saved game in the club library for private MP4 playback.
      </section>
    )
  return (
    <section className="panel player">
      <div className="screen">
        <div className={'frame ' + corner}>
          {local ? (
            <video
              ref={media}
              playsInline
              controls={!corner}
              onLoadedMetadata={() => jump(target.current)}
              onError={() => fail(true)}
              onPlay={() => play(true)}
              onPause={() => play(false)}
              src={'/api/games/' + g.id + '/movie'}
            />
          ) : (
            <div ref={frame} />
          )}
        </div>
        {error ? (
          <div className="fallback">
            Playback unavailable
            {g.config.video && (
              <a
                href={'https://www.youtube.com/watch?v=' + g.config.video + '&t=' + linkAt + 's'}
                target="_blank"
                rel="noreferrer"
              >
                Open on YouTube <ExternalLink />
              </a>
            )}
            {!local && !offline && g.config.upload && (
              <button
                onClick={() => {
                  useLocal(true)
                  fail(false)
                }}
              >
                Play uploaded MP4
              </button>
            )}
          </div>
        ) : (
          corner && (
            <button className="zoomed" onClick={() => zoom('All 4')}>
              <Maximize />
              Zoomed · Reset
            </button>
          )
        )}
      </div>
      <div className="controls">
        <div className="spread wrap">
          <div className="row">
            <button onClick={() => step(-1)}>
              <ChevronLeft />
              Prev
            </button>
            <button className="primary" onClick={toggle}>
              {playing ? <Pause /> : <Play />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <button onClick={() => step(1)}>
              Next
              <ChevronRight />
            </button>
          </div>
          <div className="row">
            <b className="clock">{time(clock - offset)}</b>
            <button aria-label="Back 5 seconds" onClick={() => skip(-5)}>
              <RotateCcw />
              5s
            </button>
            <button aria-label="Forward 5 seconds" onClick={() => skip(5)}>
              <RotateCw />
              5s
            </button>
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => setSpeed(+e.target.value)}
            >
              {[0.5, 0.75, 1, 1.5].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="spread wrap">
          <div className="row">
            {s.marker ? (
              <button onClick={() => jump(s.at)}>Replay section</button>
            ) : (
              ['Broom', 'Delivery', 'House'].map((view) => (
                <button key={view} onClick={() => jump(replayCue(g.config, s, view))}>
                  {view}
                </button>
              ))
            )}
            {!s.marker && !offline && !error && (
              <button
                className="link"
                title="Save the current video time as this shot’s start in this browser"
                onClick={() => {
                  const now = position()
                  if (!Number.isFinite(now)) return
                  setStartAt('Delivery')
                  change({
                    replayStart: Math.floor(Math.max(g.config.start, Math.min(now, g.config.end))),
                  })
                }}
              >
                Set start here
              </button>
            )}
          </div>
          {g.config.video && (
            <a
              href={'https://www.youtube.com/watch?v=' + g.config.video + '&t=' + linkAt + 's'}
              target="_blank"
              rel="noreferrer"
            >
              YouTube <ExternalLink />
            </a>
          )}
        </div>
        <div className="spread wrap">
          <Choose items={views} value={view} set={zoom} />
          {!s.marker && (
            <label className="row">
              Start at
              <select
                aria-label="Start at"
                value={startAt}
                onChange={(ev) => setStartAt(ev.target.value)}
              >
                <option>Delivery</option>
                <option value="Broom">Broom (−25s)</option>
                <option>House</option>
              </select>
            </label>
          )}
        </div>
        {!s.marker && !offline && !error && customStart && (
          <small role="status">
            Saved start · {s.time} in this browser{' '}
            <button className="link" onClick={() => change({ replayStart: undefined })}>
              Reset start
            </button>
          </small>
        )}
        {!s.marker && !offline && !error && (
          <Measure
            key={s.at}
            getTime={() => (local ? media.current?.currentTime : player.current?.getCurrentTime())}
            change={change}
            locked={locked}
          />
        )}
        {!s.direction && !s.marker && (
          <div className="row wrap">
            <small>Target for end {s.end}</small>
            <Choose
              items={['Home', 'Away']}
              value={side}
              set={(v) => setTargetSide({ ...targetSide, [s.end]: v })}
            />
            {!side && <small>Choose a target for camera zoom.</small>}
          </div>
        )}
        {!offline && g.config.video && g.config.upload && (
          <button
            className="link"
            onClick={() => {
              useLocal(!local)
              fail(false)
              play(false)
            }}
          >
            Switch to {local ? 'YouTube' : 'uploaded recording'}
          </button>
        )}
      </div>
    </section>
  )
}
function House({ board, title }) {
  return (
    <div>
      <small>{title}</small>
      {board ? (
        <>
          <strong>
            {board.lying ? board.lying + ' lying ' + board.count : 'No confirmed shot rock'} ·{' '}
            {board.ring || '—'}
          </strong>
          <p>{board.summary}</p>
          <small>
            In house R/Y {board.redStones ?? '?'}/{board.yellowStones ?? '?'} · Guards{' '}
            {board.redGuards ?? '?'}/{board.yellowGuards ?? '?'} {board.guarded ? ' · Guarded' : ''}
          </small>
        </>
      ) : (
        'Unknown'
      )}
    </div>
  )
}
export function Detail({ s, g, patch, change, offline, locked, fix, confirmShot }) {
  if (!s) return null
  const decision = g.strategy?.decisions?.[s.seq]
  const end = g.ends.find((e) => e.number === s.end)
  return (
    <section className="panel details">
      <div className="spread">
        <div>
          <small>
            End {s.end} · {s.rock ? 'Rock ' + s.rock : 'Unconfirmed clip'} · {s.time}
          </small>
          <h2>
            <Dot team={s.team} />
            {s.player}
          </h2>
          <small>
            {s.teamRock ? 'Team rock ' + s.teamRock + ' · ' : ''}
            {s.entering ? 'Entering ' + s.entering.join('–') + ' · ' : ''}
            {end.hammer ? end.hammer + ' hammer · ' : ''}
            {s.direction ? 'To ' + s.direction : 'Target unknown'}
          </small>
        </div>
        <div className="rating">
          <b>{pct(s.grade)}</b>
          {verdict(s.grade)}
        </div>
      </div>
      <div className="row wrap">
        {[
          s.provisional && 'Provisional',
          s.callConfirmed && 'Call confirmed',
          s.hammer && 'Hammer',
          s.color && 'Stream label: ' + s.color,
          s.stick && 'Verify rock',
          s.identityWarning && 'Check stick vs slide',
          s.colorConflict && 'Check stone color',
          s.check && 'Check ID',
          s.disagreement && 'Model disagreement',
          s.edited && 'Edited',
          s.reviewed && 'Reviewed',
          s.confidence + ' confidence',
        ]
          .filter(Boolean)
          .map((v) => (
            <span className={cls('chip', /Low|Check|Verify|disagreement/.test(v) && 'warning')} key={v}>
              {v}
            </span>
          ))}
      </div>
      <div className="stats">
        {[
          ['Called (est.)', s.called],
          ['Actual shot', s.actual],
          ['Red WP change', delta(s.wpa) + ' · ' + wp(s.wpBefore) + ' → ' + wp(s.wpAfter)],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v || 'Unknown'}</strong>
          </div>
        ))}
      </div>
      {(s.before || s.after) && (
        <div className="grid2 house">
          <House title="House before" board={s.before} />
          <House title="House after" board={s.after} />
        </div>
      )}
      {s.evidence && (
        <details>
          <summary>Why this call?</summary>
          <p>{s.evidence}</p>
          {s.previousEstimate && (
            <small>
              Before member review · {s.previousEstimate.called} · {pct(s.previousEstimate.grade)}
            </small>
          )}
        </details>
      )}
      <h4 title="0 Missed · 25 Mostly missed · 50 Partial · 75 Mostly made · 100 Made">
        Execution rating <Info />
      </h4>
      <p>
        {s.why || s.evidence || 'No execution notes available.'}{' '}
        {s.min != null && s.max != null ? 'Plausible range ' + s.min + '–' + s.max + '%.' : ''}
      </p>
      {decision && (
        <>
          <h4>Strategy call · {decision.rating}</h4>
          <p>{decision.reason}</p>
          {decision.miss && <p>Miss plan · {decision.miss}</p>}
          {decision.alternative && <p>Alternative · {decision.alternative}</p>}
        </>
      )}
      {s.note && <p>Your note · {s.note}</p>}
      {!offline && (
        <fieldset disabled={locked}>
          {locked && <small>Wait for the current job to finish before editing.</small>}
          {g.config.quality === 'Quick' && (
            <button className="primary" onClick={confirmShot}>
              {s.provisional ? 'Confirm delivery & rock' : 'Correct delivery'}
            </button>
          )}
          <h4>Override grade</h4>
          <div className="row wrap">
            {[0, 25, 50, 75, 100].map((v) => (
              <button key={v} aria-pressed={patch?.grade === v} onClick={() => change({ grade: v })}>
                {v}%
              </button>
            ))}
            <button onClick={() => change({ grade: undefined })}>Clear</button>
          </div>
          <details>
            <summary>Check or correct splits</summary>
            <p>
              Back to hog <b>{split(s.back)}</b> · Hog to hog <b>{split(s.hog)}</b>
            </p>
            {!!s.timingWarnings?.length && !s.timingEdited && (
              <small className="warning">{s.timingWarnings.join(' ')}</small>
            )}
            <p>
              Original back to hog {split(s.originalBack)}, hog to hog {split(s.originalHog)}.
              Corrections are local and leave grades unchanged.
            </p>
            <form
              key={s.at + '-' + s.back + '-' + s.hog + '-' + s.timingFlag}
              onSubmit={(ev) => {
                ev.preventDefault()
                const data = new FormData(ev.target)
                const get = (k) => (data.get(k) === '' ? null : Number(data.get(k)))
                const back = get('back'),
                  hog = get('hog')
                change({
                  back: back === s.originalBack ? undefined : back,
                  hog: hog === s.originalHog ? undefined : hog,
                  timingFlag: data.has('flag'),
                })
                ev.target.parentElement.open = false
              }}
            >
              <div className="grid2">
                <label>
                  Back to hog (s)
                  <input
                    name="back"
                    type="number"
                    min=".1"
                    max="30"
                    step=".1"
                    defaultValue={s.back ?? ''}
                  />
                </label>
                <label>
                  Hog to hog (s)
                  <input
                    name="hog"
                    type="number"
                    min=".1"
                    max="60"
                    step=".1"
                    defaultValue={s.hog ?? ''}
                  />
                </label>
              </div>
              <label>
                <input name="flag" type="checkbox" defaultChecked={s.timingFlag} />
                Flag split for review
              </label>
              <div className="row">
                <button>Save splits</button>
                <button
                  type="button"
                  onClick={() => change({ back: undefined, hog: undefined, timingFlag: undefined })}
                >
                  Restore splits
                </button>
              </div>
            </form>
          </details>
          <details>
            <summary>Edit call / note</summary>
            <form
              key={s.at}
              onSubmit={(ev) => {
                ev.preventDefault()
                change(Object.fromEntries(new FormData(ev.target)))
                ev.target.parentElement.open = false
              }}
            >
              <div className="grid2">
                <label>
                  Called shot
                  <input name="called" defaultValue={s.called} />
                </label>
                <label>
                  Actual shot
                  <input name="actual" defaultValue={s.actual} />
                </label>
              </div>
              <label>
                Your note
                <textarea name="note" defaultValue={s.note} />
              </label>
              <button>Save edits</button>
            </form>
          </details>
          <div className="spread">
            <button onClick={() => change({ reviewed: !s.reviewed })}>
              <Check />
              {s.reviewed ? 'Reviewed' : 'Mark reviewed'}
            </button>
            <button onClick={fix}>
              <SlidersHorizontal />
              Fix end
            </button>
          </div>
        </fieldset>
      )}
      <details>
        <summary>Shot evidence, WP detail & camera guide</summary>
        <p>
          {s.depth} · {s.direction || 'Unknown'} target {s.shooter && ' · ' + s.shooter}
        </p>
        <p>{s.original && 'Original result · ' + s.original}</p>
        {s.passes?.map((x, i) => (
          <small key={i}>
            Pass {i + 1} · Back {split(x.back)} · Hog {split(x.hog)}
          </small>
        ))}
        <p>
          {s.leverageIndex != null && (
            <>
              Leverage {s.leverageIndex.toFixed(2)}× · Spread {wp(s.leverage)} ·{' '}
            </>
          )}
          Shooter WPA {delta(s.own)}
        </p>
        <p>Delivery / House overhead / Broom · {cameras(s.direction).slice(1).join(' / ')}</p>
        <p>
          J / K step · Space play · ← / → skip 5s · Shift + arrow 1s · B / D / H cue · 1–4 zoom ·
          Esc reset
        </p>
      </details>
    </section>
  )
}
