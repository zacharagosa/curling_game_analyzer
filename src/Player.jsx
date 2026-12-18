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
import { verdict } from '../shared/curling'
let youtube
function yt() {
  if (!youtube)
    youtube = new Promise((ok, fail) => {
      window.onYouTubeIframeAPIReady = () => ok(window.YT)
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.onerror = fail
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
export function Player({ s, g, step, offline }) {
  const [speed, setSpeed] = usePref('speed', 1),
    [view, zoom] = usePref('zoom', 'All 4'),
    [auto, cue] = usePref('cue', true)
  const [local, useLocal] = useState(false),
    [error, fail] = useState(false),
    [playing, play] = useState(false)
  const frame = useRef(),
    media = useRef(),
    player = useRef(),
    target = useRef(0)
  const corner = cameras(s?.direction)[views.indexOf(view)]
  function jump(at) {
    target.current = Math.max(0, at)
    if (local && media.current) media.current.currentTime = target.current
    else player.current?.seekTo(target.current, true)
  }
  const skip = (n) =>
    jump(
      ((local ? media.current?.currentTime : player.current?.getCurrentTime()) ?? target.current) + n,
    )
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
    if (s) jump(s.at - (auto ? 25 : 0))
  }, [s?.at, auto])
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
        arrowleft: () => skip(-5),
        arrowright: () => skip(5),
        b: () => jump(s.at - 25),
        d: () => jump(s.at),
        h: () => jump(s.at + 14),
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
            <a href={s.url} target="_blank" rel="noreferrer">
              Open on YouTube <ExternalLink />
            </a>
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
            <button onClick={() => skip(-5)}>
              <RotateCcw />
              5s
            </button>
            <button onClick={() => skip(5)}>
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
            {['Broom −25s', 'Delivery', 'House'].map((t, i) => (
              <button key={t} onClick={() => jump(s.at + [-25, 0, 14][i])}>
                {t}
              </button>
            ))}
          </div>
          <a href={s.url} target="_blank" rel="noreferrer">
            YouTube <ExternalLink />
          </a>
        </div>
        <div className="spread wrap">
          <Choose items={views} value={view} set={zoom} />
          <label>
            <input type="checkbox" checked={auto} onChange={() => cue(!auto)} />
            Auto-cue −25s
          </label>
        </div>
        {!corner && view !== views[0] && <small>Direction unknown. Showing all cameras.</small>}
        {!offline && g.config.upload && (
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
export function Detail({ s, g, patch, change, offline, locked, fix }) {
  if (!s) return null
  const decision = g.strategy?.decisions[s.seq]
  return (
    <section className="panel details">
      <div className="spread">
        <div>
          <small>
            End {s.end} · Rock {s.rock} · {s.time}
          </small>
          <h2>
            <Dot team={s.team} />
            {s.player}
          </h2>
        </div>
        <div className="rating">
          <b>{pct(s.grade)}</b>
          {verdict(s.grade)}
        </div>
      </div>
      <div className="row wrap">
        {[
          s.hammer && 'Hammer',
          s.color && 'Stream label: ' + s.color,
          s.stick && 'Verify rock',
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
          ['Back → Hog', split(s.back)],
          ['Hog → Hog', split(s.hog)],
          ['Red WP change', delta(s.wpa) + ' · ' + wp(s.wpBefore) + ' → ' + wp(s.wpAfter)],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v || 'Unknown'}</strong>
          </div>
        ))}
      </div>
      <div className="grid2 house">
        <House title="House before" board={s.before} />
        <House title="House after" board={s.after} />
      </div>
      <h4 title="0 Missed · 25 Mostly missed · 50 Partial · 75 Mostly made · 100 Made">
        Execution rating <Info />
      </h4>
      <p>
        {s.why} {s.min != null && s.max != null ? 'Plausible range ' + s.min + '–' + s.max + '%.' : ''}
      </p>
      {decision && (
        <>
          <h4>Strategy call · {decision.rating}</h4>
          <p>{decision.reason}</p>
          <p>Miss plan · {decision.miss}</p>
          {decision.alternative && <p>Alternative · {decision.alternative}</p>}
        </>
      )}
      {s.note && <p>Your note · {s.note}</p>}
      {!offline && (
        <fieldset disabled={locked}>
          {locked && <small>Wait for the current job to finish before editing.</small>}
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
        <summary>Timing passes, WP detail & camera guide</summary>
        <p>
          {s.depth} · {s.direction || 'Unknown'} target · {s.shooter}
        </p>
        <p>
          {s.evidence} · Original result: {s.original || '—'}
        </p>
        {s.passes?.map((x, i) => (
          <small key={i}>
            Pass {i + 1} · Back {split(x.back)} · Hog {split(x.hog)}
          </small>
        ))}
        <p>
          Leverage {wp(s.leverage)} · Shooter WPA {delta(s.own)}
        </p>
        <p>Delivery / House overhead / Broom · {cameras(s.direction).slice(1).join(' / ')}</p>
        <p>J / K step · Space play · ← / → skip 5s · B / D / H cue · 1–4 zoom · Esc reset</p>
      </details>
    </section>
  )
}
