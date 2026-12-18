import { defaultProfile, profileLabel } from '../shared/models'
import { Decisions, EndComparison } from './Decisions'
import { Coaching } from './Coaching'
import React, { useState, useEffect, useRef } from 'react'
import { Info, Check, TriangleAlert, Sparkles, PlayCircle } from 'lucide-react'
import { wp, pct, score, result, delta, split, Choose, Dot, cls, usePref } from './common'
import { teams, roles, time, shotType, mean } from '../shared/curling'
export function Chart({ g, s, select, jump }) {
  const [mode, set] = usePref('highlights', 'Big swings'),
    [hover, show] = useState(null)
  const shots = g.ends.flatMap((e) => e.shots)
  const count = Math.max(1, g.ends.at(-1)?.number || 0)
  const x = (a) => (100 * (a.end - 1 + a.rock / 16)) / count,
    y = (n) => 100 * (1 - n)
  const selected = hover || s
  const current = g.ends.find((e) => e.number === selected?.end)
  const plotted = shots.filter((a) => a.rock != null && a.wpAfter != null)
  const curves = []
  for (const e of g.ends) {
    const left = (100 * (e.number - 1)) / count,
      right = (100 * e.number) / count
    let last = left
    const points = e.shots.filter((a) => a.rock != null && a.wpAfter != null)
    if (!points.length && e.startWP != null && e.endWP != null)
      curves.push([left, e.startWP, right, e.endWP, true])
    for (const a of points) {
      if (a.wpBefore != null) curves.push([last, a.wpBefore, x(a), a.wpAfter, false])
      last = x(a)
    }
  }
  const seekEnd = (e) => {
    if (!e) return
    if (e.shots.length) select(e.shots[0])
    else jump(e.start)
  }
  return (
    <section className="panel chart">
      <div className="spread wrap">
        <div className="row wrap chart-title">
          <h3>
            <Dot team="Red" />
            Red win probability
          </h3>
          <span className="chip">{g.imported ? 'Original CSV' : 'Club League'}</span>
          {selected && (
            <b className="chart-focus">
              E{selected.end}
              {selected.rock ? ' · R' + selected.rock : ''} · {selected.player} &nbsp;
              {selected.wpAfter != null ? (
                <>
                  {wp(selected.wpBefore)} → {wp(selected.wpAfter)}{' '}
                  <span className={selected.wpa >= 0 ? 'positive' : 'negative'}>
                    {delta(selected.wpa)}
                  </span>
                </>
              ) : current?.startWP != null ? (
                'Entering ' + wp(current.startWP)
              ) : (
                'Unconfirmed'
              )}
            </b>
          )}
          <span className="hint" tabIndex="0">
            How it’s calculated <Info />
            <span>
              {g.method}
              <br />
              WPA residual {delta(g.sanity.residual)} · Concession {delta(g.sanity.concession)}
            </span>
          </span>
        </div>
        {!!plotted.length ? (
          <Choose items={['Big swings', 'Skips', 'None']} value={mode} set={set} />
        ) : (
          <small>Dashed line · end estimates only</small>
        )}
      </div>
      <div className="plot" onMouseLeave={() => show(null)}>
        {[0, 25, 50, 75, 100].map((v) => (
          <div key={v} className={'horizontal ' + (v === 50 ? 'half' : '')} style={{ top: v + '%' }}>
            {v % 50 === 0 && <span>{100 - v}%</span>}
          </div>
        ))}
        {Array.from({ length: count }, (_, i) => {
          const e = g.ends.find((e) => e.number === i + 1)
          return (
            <div
              key={i}
              className={'vertical ' + (i + 1 === selected?.end ? 'active-end' : '')}
              style={{ left: (i * 100) / count + '%', width: 100 / count + '%' }}
            >
              <button
                className="endtick"
                disabled={!e || (!e.shots.length && e.start == null)}
                onClick={() => seekEnd(e)}
              >
                E{i + 1}
                {(e?.after || (e?.conceded && e.entering)) && (
                  <span> · {(e.after || e.entering).join('–')}</span>
                )}
              </button>
            </div>
          )
        })}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="lines" aria-hidden="true">
          {curves.map(([l, a, r, b, dashed], i) => (
            <g key={i}>
              <polygon
                points={l + ',50 ' + l + ',' + y(a) + ' ' + r + ',' + y(b) + ' ' + r + ',50'}
                fill={b >= 0.5 ? '#ed62682b' : '#eeb33335'}
              />
              <line
                x1={l}
                y1={y(a)}
                x2={r}
                y2={y(b)}
                stroke="#1e3455"
                strokeWidth="2"
                strokeDasharray={dashed ? '5 4' : undefined}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ))}
        </svg>
        {g.ends
          .filter((e) => !e.shots.some((a) => a.wpAfter != null) && e.endWP != null)
          .map((e) => (
            <button
              key={e.number}
              className="point boundary"
              style={{ left: (100 * e.number) / count + '%', top: y(e.endWP) + '%' }}
              title={'End ' + e.number + ' · ' + wp(e.endWP)}
              onClick={() => seekEnd(e)}
            />
          ))}
        {plotted.map((a) => (
          <button
            key={a.seq}
            aria-label={'Go to end ' + a.end + ' rock ' + a.rock}
            onFocus={() => show(a)}
            onBlur={() => show(null)}
            onPointerEnter={() => show(a)}
            onClick={() => {
              show(null)
              select(a)
            }}
            className={cls(
              'point',
              a.seq === selected?.seq && 'current',
              ((mode === 'Big swings' && Math.abs(a.wpa) >= 0.04) ||
                (mode === 'Skips' && a.role === 'Skip')) &&
                'big',
              a.wpa < 0 ? 'loss' : 'gain',
            )}
            style={{ left: x(a) + '%', top: y(a.wpAfter) + '%' }}
          />
        ))}
        {hover && (
          <div
            className="tip"
            style={{ left: Math.max(12, Math.min(88, x(hover))) + '%', top: y(hover.wpAfter) + '%' }}
          >
            E{hover.end} · R{hover.rock} · {wp(hover.wpAfter)} ({delta(hover.wpa)})
          </div>
        )}
        {!curves.length && !plotted.length && (
          <div className="plotempty">Enter the end score and hammer to estimate win probability.</div>
        )}
      </div>
    </section>
  )
}
function Leaderboard({ g, filterPlayer }) {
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
                <td>
                  <button className="link" disabled={!r.count} onClick={() => filterPlayer(t, r.role)}>
                    {r.role}
                  </button>
                </td>
                <td>{r.count}</td>
                <td>{pct(r.pct)}</td>
                <td>{delta(r.wpa)}</td>
                <td>{split(r.back)}</td>
                <td>{split(r.hog)}</td>
              </tr>
            ))}
        </tbody>
      </table>
      {g.ends.some((e) => e.shots.some((s) => s.team === t && !s.role)) && (
        <small>
          Unassigned clips are excluded from player averages. Confirm a rock number to assign its
          position.
        </small>
      )}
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
      <div className="row wrap">
        {Object.entries(c.counts).map(([k, n]) => (
          <span key={k} className={'verdict ' + k}>
            {n} {k}
          </span>
        ))}
      </div>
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
        <p className="metric-note">
          Hammer counts scores of 2+. Force counts singles and steals. Both exclude blanks. Strict force
          counts singles only.
        </p>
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
          {c.unknown ? (
            <>
              Hammer retained / flipped · {c.retained} / {c.flips}
            </>
          ) : (
            <>
              Hammer held / scored · {c.held} / {c.scored}
            </>
          )}
        </p>
        <p>
          Center / corner with hammer · {c.guardMix[0].join(' / ')}
          <br />
          Without hammer · {c.guardMix[1].join(' / ')}
          <br />
          Peels · {c.peels}
        </p>
        <table>
          <thead>
            <tr>
              <th>Position</th>
              <th>Draw</th>
              <th>Hit</th>
            </tr>
          </thead>
          <tbody>
            {c.positions.map((x) => (
              <tr key={x.role}>
                <td>{x.role}</td>
                <td>{pct(x.draw)}</td>
                <td>{pct(x.hit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {[c.scoreMix, c.phaseMix, c.pressureMix].map(
          (m, i) =>
            Object.keys(m).length > 0 && (
              <table key={i}>
                <thead>
                  <tr>
                    <th>{['Score', 'Phase', 'Pressure'][i]}</th>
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
            ),
        )}
      </details>
    </div>
  )
}
function Strategy({ g, s, select, offline, locked, generate, job, jump }) {
  const r = g.strategy
  const [profile, setProfile] = useState(
    r?.modelProfile ?? g.config.modelProfile ?? defaultProfile(g.config.quality),
  )
  const strategySource = g.config.quality === 'Standard' ? g.config.source : 'text'
  const label = profileLabel('neon-astra', strategySource)
  const picker = (
    <div className="spread wrap">
      <strong>Review models</strong>
      <Choose
        items={[label, 'Classic']}
        value={profileLabel(profile, strategySource)}
        set={(v) => setProfile(v === 'Classic' ? 'classic' : 'neon-astra')}
      />
    </div>
  )
  return (
    <>
      {g.filmReview && (
        <div className="block">
          <h3>Game strategy</h3>
          <p>{g.filmReview.summary}</p>
          <small>
            {g.filmReview.caveat} {g.filmReview.model && ' · ' + g.filmReview.model}
          </small>
          {g.filmReview.notes.map((note, i) => (
            <div key={i}>
              <button className="link" onClick={() => jump(note.at)}>
                <PlayCircle />
                {time(note.at)}
              </button>
              <p>{note.text}</p>
            </div>
          ))}
        </div>
      )}
      <Coaching g={g} s={s} select={select} offline={offline} />
      <div className="block">
        {!offline && !!g.summary.assigned && !r?.imported && (
          <>
            {picker}
            <button
              disabled={locked || !g.summary.total}
              className="primary"
              onClick={() => generate(profile)}
            >
              <Sparkles />
              {job?.kind === 'strategy' && job.status === 'failed'
                ? 'Retry'
                : r
                  ? 'Regenerate'
                  : 'Generate'}{' '}
              strategy review
            </button>
          </>
        )}
        {!r && (
          <p>
            {g.summary.assigned
              ? 'Evaluate the calls separately from execution.'
              : 'Confirm delivery slots to review individual decisions.'}
          </p>
        )}
        {r && (
          <>
            {r.imported && <strong className="eyebrow">GAME STRATEGY</strong>}
            <h3>{r.theme}</h3>
            <p>{r.overview}</p>
            <small>
              {r.caveat}{' '}
              {r.unknown
                ? 'Scores or hammer unknown. DQI uses phase weighting.'
                : 'DQI weights leverage and certainty.'}
            </small>
            {r.usage && (
              <small>
                {r.model && r.model + ' · '}
                {r.usage.calls} calls · {r.usage.tokens} tokens · {r.usage.hits} cached ·{' '}
                {r.usage.snapshots} snapshots
              </small>
            )}
          </>
        )}
      </div>
      {r && (
        <>
          {r.imported && !offline && (
            <div className="block">
              <details>
                <summary>Advanced review</summary>
                <p>
                  The imported decisions are available below. Generate a fresh review of the saved calls
                  and pre-shot context with OpenAI. This uses paid requests.
                </p>
                {picker}
                <button disabled={locked} onClick={() => generate(profile)}>
                  Regenerate strategy review
                </button>
              </details>
            </div>
          )}
          <details className="report-detail">
            <summary>Team grades &amp; call breakdown</summary>
            <div className="block">
              <small>
                Each decision earns 100, 70, 30 or 0 points from Good to Poor. Certainty and{' '}
                {r.unknown ? 'shot phase' : 'leverage'} determine its weight. The matrix excludes
                low-certainty and ungraded shots. High pressure starts at 1.5× the opening score swing.
              </small>
            </div>
            <div className="strategy-cards">
              {r.cards.map((c) => (
                <Card key={c.team} card={c} review={r[c.team]} />
              ))}
            </div>
          </details>
          <details className="report-detail">
            <summary>End-by-end review</summary>
            <div className="block">
              <h3>{r.imported ? 'Key calls & Red WP' : 'End plans & Red WP'}</h3>
              {r.ends.map((x) => {
                const e = g.ends.find((e) => e.number === x.number)
                return (
                  <details key={x.number}>
                    <summary>
                      End {x.number} · {score(e.entering)} · {result(e.points)}
                    </summary>
                    <p>{x.chronology}</p>
                    {teams
                      .filter((t) => x[t])
                      .map((t) => (
                        <p key={t}>
                          <Dot team={t} />
                          {x[t]}
                        </p>
                      ))}
                    {e.outcomes && (
                      <div className="end-comparison">
                        <EndComparison end={e} />
                      </div>
                    )}
                  </details>
                )
              })}
            </div>
          </details>
          <Decisions g={g} select={select} current={s} />
        </>
      )}
    </>
  )
}
export function Sidebar({ g, s, select, tab, switchTab, low, toggle, fix, ...props }) {
  const [team, setTeam] = useState('All'),
    [end, setEnd] = useState(''),
    [role, setRole] = useState(''),
    [swing, setSwing] = useState(false),
    [type, setType] = useState('All'),
    [timing, setTiming] = useState(false)
  const all = g.ends.flatMap((e) => e.shots)
  const outcomes = g.ends
    .filter((e) => e.startWP != null && e.endWP != null && !e.shots.some((s) => s.wpa != null))
    .sort((a, b) => Math.abs(b.endWP - b.startWP) - Math.abs(a.endWP - a.startWP))
  const list =
    tab === 'Swings'
      ? g.swings.map((n) => all[n - 1])
      : all.filter(
          (a) =>
            (team === 'All' || team === a.team) &&
            (type === 'All' || shotType(a) === type) &&
            (!timing || a.timingFlag) &&
            (!end || a.end === +end) &&
            (!role || a.role === role) &&
            (!low || a.confidence === 'Low' || a.disagreement) &&
            (!swing || Math.abs(a.wpa) >= 0.04),
        )
  const aside = useRef()
  useEffect(() => {
    if (tab === 'Shots' && list.length && !list.some((x) => x.seq === s?.seq)) select(list[0], false)
    if (aside.current) aside.current.scrollTop = 0
  }, [team, end, role, type, low, timing, swing])
  useEffect(() => {
    if (!s || !['Shots', 'Swings'].includes(tab)) return
    const container = aside.current,
      row = container.querySelector('[data-seq="' + s.seq + '"]')
    if (!row) return
    const top = row.getBoundingClientRect().top - container.getBoundingClientRect().top
    if (top < 44 || top + row.offsetHeight > container.clientHeight)
      container.scrollTop += top - container.clientHeight / 2
  }, [s?.seq, tab])
  const filtered = team !== 'All' || end || role || low || swing || timing || type !== 'All'
  return (
    <aside ref={aside} className="panel sidebar">
      <div className="tabs">
        {['Shots', 'Players', 'Swings', 'Strategy'].map((t) => (
          <button
            key={t}
            aria-label={t}
            aria-pressed={t === tab}
            onClick={(ev) => {
              ev.currentTarget.closest('aside').scrollTop = 0
              switchTab(t)
            }}
          >
            {t}
            {t === 'Shots' ? ' ' + (tab === 'Shots' ? list.length : all.length) : ''}
          </button>
        ))}
      </div>
      {tab === 'Players' ? (
        <Leaderboard
          g={g}
          filterPlayer={(t, p) => {
            setTeam(t)
            setRole(p)
            setEnd('')
            setType('All')
            setSwing(false)
            setTiming(false)
            if (low) toggle()
            switchTab('Shots')
          }}
        />
      ) : tab === 'Strategy' ? (
        <Strategy g={g} s={s} select={select} {...props} />
      ) : (
        <>
          {tab === 'Shots' ? (
            <div className="filters">
              <div className="row shot-types">
                {['All', 'Draw', 'Hit', 'Guard', 'Other'].map((k) => (
                  <button key={k} aria-pressed={k === type} onClick={() => setType(k)}>
                    {k}
                    {k === 'All' || k === 'Other' ? '' : 's'}{' '}
                    <span>
                      {k === 'All' ? all.length : all.filter((s) => shotType(s) === k).length}
                    </span>
                  </button>
                ))}
              </div>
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
              <label>
                <input type="checkbox" checked={timing} onChange={() => setTiming(!timing)} />
                Check splits
              </label>
              {filtered && (
                <div className="spread full filter-summary">
                  <span>
                    {list.length} shown · {pct(mean(list.map((x) => x.grade)))} shooting
                  </span>
                  <button
                    className="link"
                    onClick={() => {
                      setTeam('All')
                      setEnd('')
                      setRole('')
                      setTiming(false)
                      setSwing(false)
                      setType('All')
                      if (low) toggle()
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <p className="block">Largest changes in Red win probability</p>
              {outcomes.map((e) => (
                <button
                  key={e.number}
                  className="end-swing spread full"
                  onClick={() => (e.shots.length ? select(e.shots[0]) : props.jump(e.start))}
                >
                  <span>
                    End {e.number} · {score(e.after)}
                    <small>
                      End estimate · {wp(e.startWP)} → {wp(e.endWP)}
                    </small>
                  </span>
                  <b className={e.endWP >= e.startWP ? 'positive' : 'negative'}>
                    {delta(e.endWP - e.startWP)}
                  </b>
                </button>
              ))}
            </>
          )}
          {!list.length && !(tab === 'Swings' && outcomes.length) && (
            <p className="block">
              {tab === 'Swings' ? 'No win probability changes available.' : 'No matching shots'}
            </p>
          )}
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
                    {a.rock ? 'R' + a.rock : 'Clip'}
                  </span>
                  <Dot team={a.team} />
                  <span className="who">
                    {a.called || a.actual || 'Unclear call'} {a.reviewed && <Check />}{' '}
                    {(a.confidence === 'Low' || a.check || a.stick || a.disagreement) && (
                      <TriangleAlert />
                    )}
                    <small>
                      {a.time} · {a.player}{' '}
                      {a.back != null || a.hog != null
                        ? ' · ' + split(a.back) + ' / ' + split(a.hog)
                        : ''}{' '}
                      {a.timingFlag && ' · Check split'}
                    </small>
                  </span>
                  <b
                    className={
                      'grade-pill ' +
                      (a.grade == null
                        ? 'ungraded'
                        : a.grade >= 75
                          ? 'made'
                          : a.grade >= 50
                            ? 'partial'
                            : 'missed')
                    }
                  >
                    {a.grade == null ? 'Verify' : pct(a.grade)}
                  </b>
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
