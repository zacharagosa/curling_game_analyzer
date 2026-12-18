import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Users,
  LogOut,
  Plus,
  FileJson,
  Download,
  RefreshCw,
  RotateCcw,
  X,
  Trash2,
  FolderOpen,
  Film,
} from 'lucide-react'
import '@fontsource-variable/dm-sans/index.css'
import './style.css'
import { Brand, api, Dot, CopyButton, ErrorLine, usePref, pct, score, result, wp } from './common'
import { Login, Members } from './Login'
import { Analyze, Job, Fix } from './Forms'
import { Player, Detail } from './Player'
import { Chart, Sidebar } from './Review'
import { teams, csv, editedGame, videoId, time } from '../shared/curling'

function download(name, body, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
function FilmReview({ game: g }) {
  const review = g.filmReview
  const videoLink = (at) =>
    'https://www.youtube.com/watch?v=' + g.config.video + '&t=' + Math.floor(at) + 's'
  return (
    <section className="panel film-review">
      <div className="spread wrap">
        <h2>Video review</h2>
        <span className="chip">
          {review.status} {review.edited && '· Edited'}
        </span>
      </div>
      <p>{review.summary}</p>
      <div className="notice">{review.caveat}</div>
      <h3>Moments to review</h3>
      {review.notes.map((note, i) => (
        <div className="film-note" key={i}>
          <a href={videoLink(note.at)} target="_blank" rel="noreferrer">
            {time(note.at)} ↗
          </a>
          <p>{note.text}</p>
        </div>
      ))}
      <details>
        <summary>Video coverage · {g.sections.length} clips</summary>
        <p>
          These are provisional readings from overlapping clips. A changed or reset graphic can be
          misleading.
        </p>
        {g.sections.map((s, i) => (
          <div className="film-note" key={i}>
            <a href={videoLink(s.start)} target="_blank" rel="noreferrer">
              {time(s.start)} ↗
            </a>
            <p>
              {s.scoreboardAtStart} → {s.scoreboardAtEnd}
            </p>
          </div>
        ))}
      </details>
      {!g.ends.length && (
        <p>
          Player grades are unavailable. No end had 16 consistent deliveries with clear timing,
          direction and stone colors.
        </p>
      )}
    </section>
  )
}
function Review({ game, offline, user, locked, action, job, revision, notify }) {
  const [tab, setTab] = usePref('tab', 'Shots'),
    [low, setLow] = useState(false),
    [fix, setFix] = useState(null),
    [seq, set] = useState(1)
  const [edits, save] = usePref('edits:' + user.email + ':' + game.id + ':' + game.created, {})
  const g = useMemo(() => editedGame(game, offline ? {} : edits), [game, edits, offline])
  const shots = g.ends.flatMap((e) => e.shots),
    s = shots[seq - 1] || shots[0]
  function select(a, move = true) {
    if (!a) return
    set(a.seq)
    if (
      move &&
      (window.innerWidth < 900 ||
        document.querySelector('.player')?.getBoundingClientRect().bottom < 200)
    )
      document.querySelector('.player')?.scrollIntoView({ behavior: 'smooth' })
  }
  function step(dir) {
    const rows = Array.from(document.querySelectorAll('.shot')).map((el) => +el.dataset.seq)
    const next =
      tab === 'Shots' && rows.length
        ? dir > 0
          ? rows.find((n) => n > s.seq)
          : rows.findLast((n) => n < s.seq)
        : s.seq + dir
    if (next && shots[next - 1]) {
      select(shots[next - 1], false)
      const row = document.querySelector('[data-seq="' + next + '"]')
      if (row) row.closest('aside').scrollTop = row.offsetTop - 160
    }
  }
  function change(patch) {
    const next = { ...edits },
      row = { ...edits[s.at], ...patch }
    for (const k of Object.keys(row)) if (row[k] === undefined || row[k] === false) delete row[k]
    if (Object.keys(row).length) next[s.at] = row
    else delete next[s.at]
    save(next)
  }
  function toggle() {
    setLow(!low)
    setTab('Shots')
  }
  const summary = g.summary
  return (
    <>
      <section className="heading spread wrap">
        <div>
          <h1>{g.title}</h1>
          <p>
            {g.config.red || 'Red'} vs {g.config.yellow || 'Yellow'} · Sheet {g.config.sheet} ·{' '}
            {new Date(g.config.date || g.created).toLocaleDateString()} · {g.config.quality}
          </p>
        </div>
        {!!shots.length && (
          <div className="row wrap">
            <div className="score">
              {summary.score ? (
                <>
                  <Dot team="Red" />
                  {summary.score[0]} – {summary.score[1]}
                  <Dot team="Yellow" />
                </>
              ) : (
                'No scoreboard'
              )}
              {summary.conceded && ' · ' + summary.conceded + ' conceded'}
            </div>
            {teams.map((t) => (
              <span key={t} className="chip">
                <Dot team={t} />
                {t} {pct(summary.shooting[t])}
              </span>
            ))}
            <button aria-pressed={low} onClick={toggle}>
              Low conf · {summary.confidence.Low}
            </button>
          </div>
        )}
      </section>
      <div className="row wrap tools">
        {!!shots.length && summary.graded < g.config.ends * 16 && !summary.conceded && (
          <span className="chip warning">
            Partial dataset · {summary.graded}/{g.config.ends * 16}
          </span>
        )}
        {!!shots.length && !offline && (
          <>
            <CopyButton value={JSON.stringify(edits, null, 2)}>Copy edits</CopyButton>
            <button
              disabled={locked}
              onClick={() => confirm('Clear your local edits for this game?') && save({})}
            >
              <RotateCcw />
              Reset
            </button>
          </>
        )}
        {!!shots.length && (
          <button onClick={() => download(g.id + '.csv', csv(g), 'text/csv')}>
            <Download />
            Export CSV
          </button>
        )}
        {g.config.source === 'youtube' && (
          <a
            href={'https://www.youtube.com/watch?v=' + g.config.video + '&t=' + g.config.start + 's'}
            target="_blank"
            rel="noreferrer"
          >
            Watch {time(g.config.start)} – {time(g.config.end)} ↗
          </a>
        )}
        <button onClick={() => download(g.id + '.json', JSON.stringify(g), 'application/json')}>
          <FileJson />
          Save JSON
        </button>
      </div>
      {g.filmReview && <FilmReview game={g} />}
      {!!g.ends.length && (
        <details className="scorecard panel">
          <summary>
            End scores & hammer · {summary.winner ? summary.winner + ' wins' : score(summary.score)}
          </summary>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  {[
                    'End',
                    'Hammer',
                    'Target',
                    'Rocks',
                    'Entering',
                    'Result',
                    'After',
                    'Source',
                    'Red WP',
                    '',
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.ends.map((e) => (
                  <tr key={e.number}>
                    <td>{e.number}</td>
                    <td>{e.hammer || '—'}</td>
                    <td>{e.direction || '—'}</td>
                    <td>
                      {e.count}
                      {e.warning ? ' ⚠' : ''}
                    </td>
                    <td>{score(e.entering)}</td>
                    <td>{result(e.points)}</td>
                    <td>{score(e.after)}</td>
                    <td title={e.note}>{e.source === 'unknown' ? 'No scoreboard' : e.source}</td>
                    <td>
                      {wp(e.startWP)} → {wp(e.endWP)}
                    </td>
                    <td>
                      {!offline && (
                        <button className="link" disabled={locked} onClick={() => setFix(e.number)}>
                          Fix end
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>{g.method}</small>
        </details>
      )}
      {shots.length > 0 && <Chart g={g} s={s} select={select} />}
      {!shots.length && g.filmReview ? null : !shots.length ? (
        <section className="panel empty">
          <Film />
          <h2>No graded deliveries yet</h2>
          <p>
            {g.config.quality === 'Quick'
              ? 'The video review appears after all clips have been checked.'
              : 'Shots appear here as each end is published.'}
          </p>
          {!offline && !!g.ends.length && (
            <button disabled={locked} onClick={() => setFix(g.ends[0].number)}>
              Fix end
            </button>
          )}
        </section>
      ) : (
        <div className="dashboard">
          <div>
            <Player g={g} s={s} offline={offline} step={step} />
            <Detail
              g={g}
              s={s}
              offline={offline}
              locked={locked}
              patch={edits[s.at]}
              change={change}
              fix={() => setFix(s.end)}
            />
          </div>
          <Sidebar
            {...{ g, s, tab, low, toggle, select, job, offline, locked }}
            switchTab={setTab}
            fix={setFix}
            generate={() =>
              confirm(
                'Use OpenAI to review the saved game? Local edits are excluded. API charges apply.',
              ) && action('strategy').catch(notify)
            }
          />
        </div>
      )}
      {fix && (
        <Fix
          g={g}
          end={fix}
          close={() => setFix(null)}
          action={(op, d) => action(op, { ...d, revision })}
        />
      )}
    </>
  )
}
function Workspace({ auth, reload }) {
  const { user } = auth
  const [list, setList] = useState([]),
    [active, busy] = useState(null),
    [current, setCurrent] = useState(null),
    [modal, setModal] = useState(''),
    [file, local] = useState(null),
    [error, fail] = useState('')
  const picker = useRef(),
    ref = useRef({}),
    version = useRef(0)
  function notify(e) {
    fail(e.message)
  }
  async function refresh(id, force = false) {
    const v = ++version.current
    const { active, games } = await api('games')
    if (v !== version.current) return
    setList(games)
    busy(active)
    const prev = ref.current
    const row = games.find((g) => g.id === (id || prev.game?.id)) || games[0]
    if (!row) {
      ref.current = {}
      setCurrent(null)
      return
    }
    if (
      force ||
      row.id !== prev.game?.id ||
      row.revision !== prev.revision ||
      JSON.stringify(row.job) !== JSON.stringify(prev.job && { ...prev.job, log: undefined })
    ) {
      const next = await api('games/' + row.id)
      if (v !== version.current) return
      ref.current = next
      setCurrent(next)
    }
  }
  useEffect(() => {
    refresh().catch(notify)
    const timer = setInterval(
      () => {
        if (navigator.onLine && !document.hidden) refresh().catch(notify)
      },
      active ? 2400 : 12000,
    )
    return () => clearInterval(timer)
  }, [active])
  const id = current?.game.id,
    game = file || current?.game,
    job = !file && current?.job
  async function action(op, data) {
    await api('games/' + id + (op ? '/' + op : ''), op ? 'POST' : 'DELETE', data)
    await refresh(id, true)
  }
  function open(gid) {
    local(null)
    setModal('')
    fail('')
    refresh(gid, true).catch(notify)
  }
  async function read(e) {
    try {
      const f = e.target.files[0]
      if (!f) return
      if (f.size > 20e6) throw Error()
      const g = JSON.parse(await f.text())
      if (
        !g.id ||
        !Number.isInteger(g.config.ends) ||
        !Array.isArray(g.ends) ||
        g.ends.length > 12 ||
        g.config.ends > 12 ||
        g.config.ends < 1 ||
        videoId(g.config.video) !== g.config.video
      )
        throw Error()
      editedGame(g, {})
      local(g)
      fail('')
    } catch {
      fail('Choose a valid Endwise game JSON file.')
    } finally {
      e.target.value = ''
    }
  }
  const choose = () => picker.current.click()
  const locked = !!active
  return (
    <>
      <header>
        <div className="shell spread wrap">
          <Brand />
          <div className="row wrap account">
            {user.admin ? (
              <button className="quiet" onClick={() => setModal('members')}>
                <Users />
                Members
              </button>
            ) : null}
            <button
              className="quiet"
              title={user.email}
              onClick={async () => {
                try {
                  await api('logout', 'POST')
                  await reload()
                } catch (e) {
                  notify(e)
                }
              }}
            >
              <LogOut />
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="shell library">
        <div className="spread wrap">
          <div className="row">
            {list.length ? (
              <>
                <select
                  aria-label="Saved games"
                  value={id || ''}
                  onChange={(e) => open(e.target.value)}
                >
                  {list.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} · {new Date(r.created).toLocaleDateString()}
                    </option>
                  ))}
                </select>
                <button className="icon" aria-label="Refresh" onClick={() => open(id)}>
                  <RefreshCw />
                </button>
                {list.find((x) => x.id === id)?.canDelete && !file && (
                  <button
                    disabled={locked}
                    className="icon danger"
                    aria-label="Delete game"
                    onClick={() =>
                      confirm('Delete the game, recording and analysis for everyone?') &&
                      action('').catch(notify)
                    }
                  >
                    <Trash2 />
                  </button>
                )}
              </>
            ) : (
              <h2>Game library</h2>
            )}
          </div>
          <div className="row">
            <input hidden ref={picker} type="file" accept=".json" onChange={read} />
            <button onClick={choose}>
              <FolderOpen />
              Load JSON
            </button>
            <button className="primary" disabled={locked} onClick={() => setModal('analyze')}>
              <Plus />
              Analyze game
            </button>
          </div>
        </div>
        {error && (
          <div className="error spread">
            {error}
            <button className="icon" onClick={() => fail('')}>
              <X />
            </button>
          </div>
        )}
        {file && (
          <div className="notice spread">
            Local JSON · View only<button onClick={() => local(null)}>Close file</button>
          </div>
        )}
        {active && (active !== id || file) && (
          <button className="notice" onClick={() => open(active)}>
            View running job →
          </button>
        )}
        {job && <Job job={job} action={(op) => action(op).catch(notify)} />}
        {game ? (
          <Boundary key={(file ? 'file:' : 'server:') + game.id}>
            <Review
              {...{ action, user, game, locked, job, notify }}
              offline={!!file}
              revision={current?.revision}
            />
          </Boundary>
        ) : (
          <section className="panel empty">
            <div className="emptyArt" />
            <h2>Review your first game</h2>
            <p>Analyze a club recording or open a saved game file.</p>
            <button onClick={choose}>
              <FileJson />
              Choose JSON file
            </button>
          </section>
        )}
      </main>
      {modal === 'members' && <Members user={user} close={() => setModal('')} />}
      {modal === 'analyze' && <Analyze auth={auth} close={() => setModal('')} created={open} />}
    </>
  )
}
class Boundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <ErrorLine error="Could not display this game. Check the file format." />
    ) : (
      this.props.children
    )
  }
}
function App() {
  const [auth, set] = useState(),
    [error, fail] = useState('')
  async function reload() {
    try {
      set(await api('me'))
      fail('')
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    reload()
    const expired = () => set({})
    window.addEventListener('expired', expired)
    return () => window.removeEventListener('expired', expired)
  }, [])
  return error ? (
    <button onClick={reload}>Retry connection · {error}</button>
  ) : !auth ? null : auth.user ? (
    <Workspace auth={auth} reload={reload} />
  ) : (
    <Login reload={reload} />
  )
}
createRoot(document.getElementById('root')).render(<App />)
