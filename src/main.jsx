import { scanPreset } from '../shared/scanTest'
import { profileLabel } from '../shared/models'
import { metrics, needsPhase } from '../shared/strategy'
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
  ScanLine,
  ExternalLink,
} from 'lucide-react'
import '@fontsource-variable/dm-sans/index.css'
import './style.css'
import { Brand, api, Dot, CopyButton, ErrorLine, usePref, pct, score, result, wp } from './common'
import { Login, Members } from './Login'
import { Analyze, Job, Fix, Delivery, AttachRecording } from './Forms'
import { Player, Detail } from './Player'
import { Chart, Sidebar } from './Review'
import { readShots, importedReview } from '../shared/import'
import { teams, csv, editedGame, videoId, time, mean, shotType } from '../shared/curling'

const Overhead = React.lazy(() => import('./Overhead'))

function download(name, body, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
function Shooting({ shots, low, toggle }) {
  const rated = shots.filter((s) => s.grade != null)
  return (
    <div className="row wrap shooting">
      {[...teams, 'Overall', 'Draw', 'Hit', 'High confidence'].map((t) => {
        const list = rated.filter((s) =>
          teams.includes(t)
            ? s.team === t
            : t === 'Overall'
              ? true
              : t === 'High confidence'
                ? s.confidence === 'High'
                : shotType(s) === t,
        )
        if (!list.length) return null
        return (
          <span className={'chip metric ' + t.toLowerCase().split(' ')[0]} key={t}>
            {teams.includes(t) && <Dot team={t} />}
            {t === 'High confidence' ? 'High conf' : t === 'Hit' || t === 'Draw' ? t + 's' : t}{' '}
            <b>{mean(list.map((s) => s.grade)).toFixed(1)}%</b> ({list.length})
          </span>
        )
      })}
      <button className="low-filter" onClick={toggle} aria-pressed={low}>
        Low conf · {shots.filter((s) => s.confidence === 'Low' || s.disagreement).length}
      </button>
    </div>
  )
}
function Review({ game, offline, user, locked, action, job, revision, notify }) {
  const [tab, setTab] = usePref('tab', 'Shots'),
    [low, setLow] = useState(false),
    [fix, setFix] = useState(null),
    [scores, showScores] = useState(false),
    [selection, replay] = useState(0),
    [seq, set] = useState(1),
    [anchor, setAnchor] = useState(null),
    [delivery, editDelivery] = useState(null)
  const [edits, save] = usePref('edits:' + user.email + ':' + game.id + ':' + game.created, {})
  const g = useMemo(() => {
    const copy = editedGame(game, offline ? {} : edits)
    if (copy.strategy?.imported) copy.strategy = importedReview(copy)
    else if (copy.strategy) {
      copy.strategy.cards = metrics(copy, copy.strategy.decisions)
      copy.strategy.unknown = needsPhase(copy)
    }
    return copy
  }, [game, edits, offline])
  const shots = g.ends.flatMap((e) => e.shots),
    s = shots[seq - 1] || shots[0]
  useEffect(() => {
    const url = new URL(window.location.href)
    const call = url.searchParams.get('strategy')
    if (offline || !call || url.searchParams.get('game') !== game.id) return
    const target = shots.find((a) => a.rock && !a.provisional && a.end + '.' + a.rock === call)
    if (target) {
      setTab('Strategy')
      select(target, false)
    }
    url.searchParams.delete('strategy')
    window.history.replaceState(null, '', url)
  }, [game.id])
  const cue = anchor ?? (!s ? g.config.start : null)
  const playback = cue == null ? s : { at: cue, marker: true }
  function jump(at) {
    if (at == null) return
    setAnchor(at)
    document.querySelector('.player')?.scrollIntoView({ block: 'nearest' })
  }
  function select(a, move = true) {
    if (!a) return
    setAnchor(null)
    set(a.seq)
    replay((x) => x + 1)
    if (
      move &&
      (window.innerWidth < 900 ||
        document.querySelector('.player')?.getBoundingClientRect().bottom < 200)
    )
      document.querySelector('.player')?.scrollIntoView({ behavior: 'smooth' })
  }
  function step(dir) {
    const rows = Array.from(document.querySelectorAll('.shot')).map((el) => +el.dataset.seq)
    if (!shots.length) {
      const markers = g.filmReview?.notes.map((n) => n.at) || []
      jump(dir > 0 ? markers.find((x) => x > cue) : markers.findLast((x) => x < cue))
      return
    }
    const filtered = ['Shots', 'Swings'].includes(tab)
    if (filtered && !rows.length && tab === 'Shots') return
    let next
    if (anchor != null)
      next = (dir > 0 ? shots.find((x) => x.at > anchor) : shots.findLast((x) => x.at < anchor))?.seq
    else if (filtered && rows.length) {
      const i = rows.indexOf(s.seq)
      next = i === -1 ? (dir > 0 ? rows[0] : rows.at(-1)) : rows[i + dir]
    } else next = s.seq + dir
    if (next && shots[next - 1]) {
      select(shots[next - 1], false)
    }
  }
  function change(patch) {
    const next = { ...edits },
      row = { ...edits[s.at], ...patch }
    const original = game.ends.flatMap((e) => e.shots).find((a) => a.at === s.at)
    for (const k of Object.keys(row))
      if (row[k] === undefined || (row[k] === false && !original?.[k])) delete row[k]
    if (Object.keys(row).length) next[s.at] = row
    else delete next[s.at]
    save(next)
  }
  function toggle() {
    setLow(!low)
    setTab('Shots')
  }
  const summary = g.summary
  const shownScore = summary.score || summary.lastScore
  return (
    <>
      <section className="heading spread wrap">
        <div>
          <div className="row wrap">
            <h1>{g.title}</h1>
            {shownScore && (
              <span className="score" title="Red – Yellow">
                {!summary.score && !summary.conceded && 'Last seen · '}
                <Dot team="Red" /> {shownScore[0]} – {shownScore[1]} <Dot team="Yellow" />
                {summary.conceded && ' · ' + summary.conceded + ' conceded'}
              </span>
            )}
          </div>
          <p>
            {[
              g.config.channel,
              g.config.league,
              g.config.sheet ? 'Sheet ' + g.config.sheet : null,
              g.config.date ? new Date(g.config.date).toLocaleDateString() : null,
              g.config.quality,
              g.config.modelProfile && profileLabel(g.config.modelProfile, g.config.source),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {!!shots.length && <Shooting shots={shots} low={low} toggle={toggle} />}
      </section>
      <div className="row wrap tools">
        {!!shots.length && (
          <span className={'chip ' + (summary.pending ? 'warning' : 'count-chip')}>
            {summary.graded}/{shots.length} graded{' '}
            {summary.pending ? ' · ' + summary.pending + ' to verify' : ''}
          </span>
        )}
        {g.config.quality === 'Quick' && !offline && g.filmReview && (
          <button disabled={locked} onClick={() => editDelivery({})}>
            <Plus />
            Add shot
          </button>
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
        {!!g.ends.length && (
          <button aria-expanded={scores} onClick={() => showScores(!scores)}>
            End scores & hammer
          </button>
        )}
        {g.config.source === 'youtube' && (
          <a
            href={'https://www.youtube.com/watch?v=' + g.config.video + '&t=' + g.config.start + 's'}
            target="_blank"
            rel="noreferrer"
          >
            Watch {time(g.config.start)} – {time(g.config.end)} <ExternalLink />
          </a>
        )}
        <button onClick={() => download(g.id + '.json', JSON.stringify(g), 'application/json')}>
          <FileJson />
          Save JSON
        </button>
      </div>

      {scores && !!g.ends.length && (
        <section className="scorecard panel">
          <strong>
            End scores & hammer · {summary.winner ? summary.winner + ' wins' : score(shownScore)}
          </strong>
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
          <small>
            {g.importNotes} {g.method}
          </small>
        </section>
      )}
      {shots.length > 0 && (
        <Chart g={g} s={anchor == null ? s : null} select={select} jump={jump} />
      )}
      {!shots.length && !g.filmReview ? (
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
            <Player
              g={g}
              s={playback}
              offline={offline}
              step={step}
              change={change}
              locked={locked}
              selection={selection}
              customStart={edits[s?.at]?.replayStart != null}
            />
            {anchor != null && s && (
              <button className="link return-shot" onClick={() => select(s, false)}>
                Return to selected shot · {s.time}
              </button>
            )}
            {g.filmReview && (
              <details className="panel coverage">
                <summary>Video coverage · {g.sections.length} clips</summary>
                <p>{g.filmReview.caveat}</p>
                {g.sections.map((v, i) => (
                  <div className="film-note" key={i}>
                    <a
                      href={'https://www.youtube.com/watch?v=' + g.config.video + '&t=' + v.start + 's'}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {time(v.start)} <ExternalLink />
                    </a>
                    <p>
                      {v.scoreboardAtStart} → {v.scoreboardAtEnd}
                    </p>
                  </div>
                ))}
              </details>
            )}
            <Detail
              g={g}
              s={s}
              offline={offline}
              locked={locked}
              confirmShot={() => editDelivery(s)}
              patch={edits[s?.at]}
              change={change}
              fix={() => setFix(s.end)}
            />
          </div>
          <Sidebar
            {...{ g, s, tab, low, toggle, select, job, offline, locked, jump }}
            switchTab={setTab}
            fix={setFix}
            generate={(modelProfile) =>
              confirm(
                'Generate a new decision review with ' +
                  (modelProfile === 'neon-astra' ? 'GPT-6.3 Astra' : 'the Classic models') +
                  '? This replaces the current review, ignores local overrides and can make over ' +
                  g.summary.assigned +
                  ' paid requests.',
              ) && action('strategy', { modelProfile }).catch(notify)
            }
          />
        </div>
      )}
      {delivery && (
        <Delivery
          g={g}
          shot={delivery}
          selected={s}
          close={() => editDelivery(null)}
          save={async (d) => {
            await action('delivery', { ...d, revision })
            setAnchor(null)
            setTab('Shots')
          }}
        />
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
  const [preset] = useState(() => scanPreset(new URL(location.href).searchParams))
  const [list, setList] = useState([]),
    [active, busy] = useState(null),
    [current, setCurrent] = useState(null),
    [modal, setModal] = useState(preset ? 'scan-link' : ''),
    [file, local] = useState(null),
    [source, setSource] = useState(null),
    [error, fail] = useState('')
  const picker = useRef(),
    ref = useRef({}),
    version = useRef(0),
    requested = useRef(new URL(window.location.href).searchParams.get('game'))
  function notify(e) {
    fail(e.message)
  }
  async function refresh(id, force = false) {
    if (id) requested.current = id
    const v = ++version.current
    const { active, games } = await api('games')
    if (v !== version.current) return
    setList(games)
    busy(active)
    const prev = ref.current
    const url = new URL(window.location.href)
    const row = games.find((g) => g.id === requested.current) || games[0]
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
      requested.current = row.id
      ref.current = next
      if (url.searchParams.get('game') !== row.id) {
        url.searchParams.delete('strategy')
        url.searchParams.set('game', row.id)
        window.history.replaceState(null, '', url)
      }
      setCurrent(next)
    }
  }
  useEffect(() => {
    if (preset) {
      const url = new URL(location.href)
      for (const key of ['scan', 'from', 'to', 'sheet']) url.searchParams.delete(key)
      history.replaceState(null, '', url)
    }
    refresh().catch(notify)
  }, [])
  useEffect(() => {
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
      const text = await f.text()
      const isCSV = /\.csv$/i.test(f.name)
      const g = isCSV ? readShots(text) : JSON.parse(text)
      setSource(isCSV ? text : null)
      if (
        !g.id ||
        !Number.isInteger(g.config.ends) ||
        !Array.isArray(g.ends) ||
        g.ends.length > 12 ||
        g.config.ends > 12 ||
        g.config.ends < 1 ||
        (!(g.config.source === 'mp4' && !g.config.video) &&
          videoId(g.config.video) !== g.config.video)
      )
        throw Error()
      editedGame(g, {})
      local(g)
      fail('')
    } catch (err) {
      fail(
        /\.csv$/i.test(e.target.files[0]?.name)
          ? err.message
          : 'Choose a valid Endwise game JSON file.',
      )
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
            <input hidden ref={picker} type="file" accept=".json,.csv" onChange={read} />
            <button onClick={choose}>
              <FolderOpen />
              Load CSV / JSON
            </button>
            <button onClick={() => setModal('overhead')}>
              <ScanLine />
              Overhead scan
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
            Local {source ? 'CSV' : 'JSON'} · View only
            {source && (
              <button
                disabled={locked}
                onClick={async () => {
                  const title = prompt(
                    'Save this CSV for everyone in the club library. Game title',
                    file.title,
                  )
                  if (!title?.trim()) return
                  try {
                    const { id } = await api('import', 'POST', { csv: source, title })
                    open(id)
                  } catch (e) {
                    notify(e)
                  }
                }}
              >
                Save to library
              </button>
            )}
            <button onClick={() => local(null)}>Close file</button>
          </div>
        )}
        {active && (active !== id || file) && (
          <button className="notice" onClick={() => open(active)}>
            View running job →
          </button>
        )}
        {job && (
          <Job
            game={game}
            job={job}
            action={(op) => action(op).catch(notify)}
            attach={
              !locked &&
              list.find((x) => x.id === id)?.canDelete &&
              game.config.source === 'youtube' &&
              game.config.quality !== 'Quick' &&
              job.kind === 'analysis' &&
              ['failed', 'interrupted', 'cancelled'].includes(job.status)
                ? () => setModal('recording:' + id)
                : null
            }
          />
        )}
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
              Choose CSV or JSON
            </button>
          </section>
        )}
      </main>
      {modal === 'recording:' + id && game && !file && (
        <AttachRecording
          game={game}
          revision={current.revision}
          auth={auth}
          attach={(data) => action('recording', data)}
          close={() => setModal('')}
        />
      )}
      {(modal === 'overhead' || modal === 'scan-link') && (
        <React.Suspense fallback={<p>Loading scanner…</p>}>
          <Overhead
            game={modal === 'scan-link' ? undefined : game}
            preset={modal === 'scan-link' ? preset : null}
            canInspect={auth.inspect}
            close={() => setModal('')}
            created={open}
            download={download}
          />
        </React.Suspense>
      )}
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
