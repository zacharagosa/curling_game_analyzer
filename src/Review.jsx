import React, { useState } from 'react'
import { Info, ArrowUpRight, Check, TriangleAlert, Sparkles, PlayCircle } from 'lucide-react'
import { wp, pct, score, result, delta, split, Choose, Dot, cls, usePref } from './common'
import { teams, roles } from '../shared/curling'
export function Chart({ g, s, select }) {
  const [mode, set] = usePref('highlights', 'Big swings'),
    [hover, show] = useState(null)
  const total = g.config.ends * 16
  const shots = g.ends.flatMap((e) => e.shots)
  const x = (a) => (((a.end - 1) * 16 + a.rock) / total) * 100
  const y = (n) => (1 - n) * 100
  const focus = hover || s
  let prev = null
  return (
    <section className="panel chart">
      <div className="spread wrap">
        <div className="row wrap">
          <h3>
            <Dot team="Red" />
            Red win probability
          </h3>
          <span className="chip">Club League</span>
          <span className="hint" tabIndex="0">
            How it’s calculated <Info />
            <span>
              {g.method}
              <br />
              WPA residual {delta(g.sanity.residual)} · Concession {delta(g.sanity.concession)}
            </span>
          </span>
        </div>
        <Choose items={['Big swings', 'Skips', 'None']} value={mode} set={set} />
      </div>
      <div className="plot" onMouseLeave={() => show(null)}>
        {[0, 50, 100].map((v) => (
          <div key={v} className="horizontal" style={{ top: v + '%' }}>
            <span>{100 - v}%</span>
          </div>
        ))}
        {Array.from({ length: g.config.ends }, (_, i) => (
          <div
            key={i}
            className="vertical"
            style={{ width: 100 / g.config.ends + '%', left: (i / g.config.ends) * 100 + '%' }}
          >
            <span>E{i + 1}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="lines">
          {shots.map((a) => {
            const start = prev && prev.end === a.end ? x(prev) : (((a.end - 1) * 16) / total) * 100
            prev = a
            return a.wpAfter != null && a.wpBefore != null ? (
              <line
                key={a.seq}
                vectorEffect="non-scaling-stroke"
                x1={start}
                y1={y(a.wpBefore)}
                x2={x(a)}
                y2={y(a.wpAfter)}
                stroke="#2066df"
                strokeWidth="2.4"
              />
            ) : null
          })}
          {prev?.wpAfter != null && g.summary.graded < total && !g.summary.conceded && (
            <line
              vectorEffect="non-scaling-stroke"
              x1={x(prev)}
              y1={y(prev.wpAfter)}
              x2="100"
              y2={y(prev.wpAfter)}
              stroke="#8395b2"
              strokeDasharray="5 4"
              strokeWidth="2"
            />
          )}
        </svg>
        {shots
          .filter((a) => a.wpAfter != null)
          .map((a) => (
            <button
              key={a.seq}
              aria-label={'Go to end ' + a.end + ' rock ' + a.rock}
              onFocus={() => show(a)}
              onBlur={() => show(null)}
              onPointerEnter={() => show(a)}
              onClick={() => select(a)}
              className={cls(
                'point',
                a.seq === focus?.seq && 'current',
                ((mode === 'Big swings' && Math.abs(a.wpa) >= 0.04) ||
                  (mode === 'Skips' && a.role === 'Skip')) &&
                  'big',
              )}
              style={{ left: x(a) + '%', top: y(a.wpAfter) + '%' }}
            />
          ))}
        {hover && (
          <div
            className="tip"
            style={{ left: Math.max(10, Math.min(90, x(hover))) + '%', top: y(hover.wpAfter) + '%' }}
          >
            E{hover.end} · R{hover.rock} · {wp(hover.wpAfter)} ({delta(hover.wpa)})
          </div>
        )}
        {!shots.some((a) => a.wpAfter != null) && (
          <div className="plotempty">Win probability needs a known score and hammer.</div>
        )}
      </div>
    </section>
  )
}
function Leaderboard({ g }) {
  return teams.map((t) => (
    <section className="block" key={t}>
      <h3>
        <Dot team={t} />
        {g.config[t.toLowerCase()] || t + ' team'}
      </h3>
      <table>
        <thead>
          <tr>
            {['Player', 'Shots', 'Shooting', 'WPA', 'Back', 'Hog'].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {g.leaders
            .filter((r) => r.team === t)
            .map((r) => (
              <tr key={r.role}>
                <td>{r.role}</td>
                <td>{r.count}</td>
                <td>{pct(r.pct)}</td>
                <td>{delta(r.wpa)}</td>
                <td>{split(r.back)}</td>
                <td>{split(r.hog)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  ))
}
function Card({ card: c, review: r }) {
  return (
    <div className="block">
      <div className="spread">
        <h3>
          <Dot team={c.team} />
          {c.team} Skip
        </h3>
        <strong>
          DQI {c.dqi ?? '—'} · {c.tier}
        </strong>
      </div>
      <small>
        {Object.entries(c.counts)
          .map(([k, n]) => n + ' ' + k)
          .join(' · ')}
      </small>
      <p>{r.summary}</p>
      <p>
        <b>Strengths</b> · {r.strengths}
      </p>
      <p>
        <b>Improve</b> · {r.improvements}
      </p>
      <table>
        <thead>
          <tr>
            <th>Process vs outcome</th>
            <th>Made ≥75%</th>
            <th>Missed</th>
          </tr>
        </thead>
        <tbody>
          {['Right call', 'Risky call'].map((v, i) => (
            <tr key={v}>
              <td>{v}</td>
              <td>{c.matrix[2 * i]}</td>
              <td>{c.matrix[2 * i + 1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>Team metrics & call mix</summary>
        {Object.entries(c.efficiency).map(([k, n]) => (
          <p key={k}>
            {k} efficiency · {wp(n)}
          </p>
        ))}
        <p>
          {Object.entries(c.execution)
            .map(([k, n]) => k + ' ' + pct(n))
            .join(' · ')}
        </p>
        <p>
          Guards with / without hammer · {c.guards.join(' / ')}
          <br />
          Hammer held / scored · {c.held} / {c.scored}
        </p>
        {[c.scoreMix, c.phaseMix].map((m, i) => (
          <table key={i}>
            <thead>
              <tr>
                <th>{i ? 'Phase' : 'Score'}</th>
                <th>Hit</th>
                <th>Draw</th>
                <th>Guard</th>
                <th>Other</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(m).map(([k, o]) => (
                <tr key={k}>
                  <td>{k}</td>
                  {Object.entries(o).map(([key, v]) => (
                    <td key={key}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </details>
    </div>
  )
}
function Strategy({ g, select, offline, locked, generate, job }) {
  const [risky, set] = useState(false),
    r = g.strategy
  return (
    <>
      <div className="block">
        {!offline && (
          <button disabled={locked || !g.summary.total} className="primary" onClick={generate}>
            <Sparkles />
            {job?.kind === 'strategy' && job.status === 'failed'
              ? 'Retry'
              : r
                ? 'Regenerate'
                : 'Generate'}{' '}
            strategy review
          </button>
        )}
        {!r && <p>Evaluate the calls separately from the execution of each shot.</p>}
        {r && (
          <>
            <h3>{r.theme}</h3>
            <p>{r.overview}</p>
            <small>
              {r.caveat}{' '}
              {r.unknown
                ? 'Scores or hammer unknown. DQI uses phase weighting.'
                : 'DQI weights leverage and certainty.'}
            </small>
            <small>
              {r.usage.calls} calls · {r.usage.tokens} tokens · {r.usage.hits} cached ·{' '}
              {r.usage.snapshots} snapshots
            </small>
          </>
        )}
      </div>
      {r && (
        <>
          {r.cards.map((c) => (
            <Card key={c.team} card={c} review={r[c.team]} />
          ))}
          <div className="block">
            <h3>End plans & Red WP</h3>
            {r.ends.map((x) => {
              const e = g.ends.find((e) => e.number === x.number)
              return (
                <details key={x.number}>
                  <summary>
                    End {x.number} · {score(e.entering)} · {result(e.points)}
                  </summary>
                  <p>{x.chronology}</p>
                  {teams.map((t) => (
                    <p key={t}>
                      <Dot team={t} />
                      {x[t]}
                    </p>
                  ))}
                  {e.outcomes && (
                    <div className="grid2">
                      {Object.entries(e.outcomes).map(([k, v]) => (
                        <span key={k} className={+k === e.points ? 'selected' : ''}>
                          {result(+k)} · {wp(v)}
                        </span>
                      ))}
                    </div>
                  )}
                </details>
              )
            })}
          </div>
          <div className="spread block">
            <h3>Decisions</h3>
            <label>
              <input type="checkbox" checked={risky} onChange={() => set(!risky)} />
              Questionable / Poor
            </label>
          </div>
          {g.ends
            .flatMap((e) => e.shots)
            .map((s) => {
              const d = r.decisions[s.seq]
              if (!d || (risky && !['Questionable', 'Poor'].includes(d.rating))) return null
              return (
                <article key={s.seq} className="block">
                  <button className="link" onClick={() => select(s)}>
                    <PlayCircle />E{s.end} · R{s.rock} · {s.player} · {d.rating}
                  </button>
                  <small>
                    {score(s.entering)} · {s.called} → {s.actual} · {pct(s.grade)} · Leverage{' '}
                    {wp(s.leverage)} · WPA {delta(s.own)}
                  </small>
                  <p>
                    {d.caller} · {d.certainty} certainty {d.verified ? ' · Board verified' : ''} · Prior
                    form {wp(d.form)}
                  </p>
                  <strong>{d.objective}</strong>
                  <p>{d.reason}</p>
                  <p>Miss plan · {d.miss}</p>
                  {d.alternative && <p>Alternative · {d.alternative}</p>}
                  {d.ev && (
                    <small>
                      Illustrative win estimates ·{' '}
                      {Object.entries(d.ev)
                        .map(([k, v]) => k + ' ' + wp(v.ownWin))
                        .join(' · ')}
                    </small>
                  )}
                </article>
              )
            })}
        </>
      )}
    </>
  )
}
export function Sidebar({ g, s, select, tab, switchTab, low, toggle, fix, ...props }) {
  const [team, setTeam] = useState('All'),
    [end, setEnd] = useState(''),
    [role, setRole] = useState(''),
    [swing, setSwing] = useState(false)
  const all = g.ends.flatMap((e) => e.shots)
  const list =
    tab === 'Swings'
      ? g.swings.map((n) => all[n - 1])
      : all.filter(
          (a) =>
            (team === 'All' || team === a.team) &&
            (!end || a.end === +end) &&
            (!role || a.role === role) &&
            (!low || a.confidence === 'Low' || a.disagreement) &&
            (!swing || Math.abs(a.wpa) >= 0.04),
        )
  return (
    <aside className="panel sidebar">
      <div className="tabs">
        {['Shots', 'Players', 'Swings', 'Strategy'].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => switchTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Players' ? (
        <Leaderboard g={g} />
      ) : tab === 'Strategy' ? (
        <Strategy g={g} select={select} {...props} />
      ) : (
        <>
          {tab === 'Shots' ? (
            <div className="filters">
              <Choose value={team} set={setTeam} items={['All', ...teams]} />
              <select aria-label="Filter end" value={end} onChange={(e) => setEnd(e.target.value)}>
                <option value="">All ends</option>
                {g.ends.map((x) => (
                  <option value={x.number} key={x.number}>
                    End {x.number}
                  </option>
                ))}
              </select>
              <select aria-label="Position" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="">All roles</option>
                {roles.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <label>
                <input type="checkbox" checked={low} onChange={toggle} />
                Low confidence
              </label>
              <label>
                <input type="checkbox" checked={swing} onChange={() => setSwing(!swing)} />
                Swings ≥4%
              </label>
            </div>
          ) : (
            <p className="block">Largest changes in Red win probability</p>
          )}
          {!list.length && <p className="block">No matching shots</p>}
          {list.map((a, i) => {
            const e = g.ends.find((e) => e.number === a.end)
            return (
              <React.Fragment key={a.seq}>
                {tab === 'Shots' && list[i - 1]?.end !== a.end && (
                  <div className="endhead spread">
                    <strong>
                      End {a.end} {e.warning && ' · ' + e.count + '/16'}
                    </strong>
                    <span>
                      {e.hammer || 'Unknown'} hammer · {score(e.after)}
                    </span>
                    {!props.offline && (
                      <button className="link" disabled={props.locked} onClick={() => fix(e.number)}>
                        Fix end
                      </button>
                    )}
                  </div>
                )}
                <button
                  className="shot"
                  data-seq={a.seq}
                  aria-current={s?.seq === a.seq}
                  onClick={() => select(a)}
                >
                  <span className="number">
                    {tab === 'Swings' ? 'E' + a.end + ' · ' : ''}
                    {a.rock}
                  </span>
                  <Dot team={a.team} />
                  <span className="who">
                    {a.player} {a.reviewed && <Check />}{' '}
                    {(a.confidence === 'Low' || a.check || a.stick || a.disagreement) && (
                      <TriangleAlert />
                    )}
                    <small>
                      {a.actual || a.called} · {a.time}
                    </small>
                  </span>
                  <b>{pct(a.grade)}</b>
                  <span className={cls('wpa', a.wpa > 0 ? 'positive' : a.wpa < 0 ? 'negative' : '')}>
                    {delta(a.wpa)}
                  </span>
                </button>
              </React.Fragment>
            )
          })}
        </>
      )}
    </aside>
  )
}
