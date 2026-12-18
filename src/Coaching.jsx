import React, { useState } from 'react'
import { PlayCircle, Crosshair, Target, BookOpen, ChevronRight } from 'lucide-react'
import { CopyButton, Dot, wp, pct, score } from './common'
import { teams, other } from '../shared/curling'
import {
  assigned,
  endPlan,
  guardRule,
  priorForm,
  scenarios,
  shotPlan,
  sources,
  teamReport,
} from '../shared/coaching'

function ScoreLab({ g, e, team }) {
  const opening = endPlan(g, e, team)
  const [margin, setMargin] = useState(opening?.margin ?? 0)
  const [last, setLast] = useState(opening?.hammer ?? true)
  const [left, setLeft] = useState(opening?.left ?? Math.min(2, g.config.ends))
  const limit = Math.max(8, Math.abs(opening?.margin ?? 0))
  const difference = team === 'Red' ? margin : -margin
  const end = {
    number: g.config.ends - left + 1,
    hammer: last ? team : other(team),
    entering: [Math.max(0, difference), Math.max(0, -difference)],
  }
  const plan = endPlan(g, end, team)
  const changed =
    !opening || last !== opening.hammer || margin !== opening.margin || left !== opening.left
  return (
    <details className="score-lab">
      <summary>What if the score changed?</summary>
      <div className="lab-fields">
        <label>
          {team} enters
          <select value={margin} onChange={(ev) => setMargin(+ev.target.value)}>
            {Array.from({ length: 2 * limit + 1 }, (_, i) => i - limit).map((n) => (
              <option key={n} value={n}>
                {n > 0 ? 'Up ' + n : n < 0 ? 'Down ' + -n : 'Tied'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hammer
          <select value={end.hammer} onChange={(ev) => setLast(ev.target.value === team)}>
            {teams.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Ends left
          <select value={left} onChange={(ev) => setLeft(+ev.target.value)}>
            {Array.from({ length: g.config.ends }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="spread wrap">
        <b>{changed ? 'Practice situation' : 'Entering end ' + e.number}</b>
        {changed && opening && (
          <button
            className="link"
            onClick={() => {
              setLeft(opening.left)
              setMargin(opening.margin)
              setLast(opening.hammer)
            }}
          >
            Reset to game
          </button>
        )}
      </div>
      <p>
        <strong>{plan.title}</strong> · {plan.opening}
      </p>
      <table>
        <thead>
          <tr>
            <th>Result</th>
            <th>After end</th>
            <th>Next hammer</th>
            <th>{team} win</th>
          </tr>
        </thead>
        <tbody>
          {scenarios(g, end, team).map((row) => (
            <tr key={row.points}>
              <td>{row.label}</td>
              <td>{row.state}</td>
              <td>{row.next || '—'}</td>
              <td>{wp(row.win)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        Club League estimates assume each result has happened, a blank keeps hammer and ties go to an
        extra end. The model uses the score, hammer and ends left. It ignores the current house and how
        likely each result is. Changing these settings leaves the game untouched.
      </small>
    </details>
  )
}

function Practice({ g, s, e, offline }) {
  const advice = shotPlan(g, e, s)
  if (!advice) return null
  const { plan, option, miss, remaining } = advice
  const form = priorForm(g, s)
  const decision = g.strategy?.decisions?.[s.seq]
  const board = s.before
  const link = new URL(window.location.pathname, window.location.origin)
  link.searchParams.set('game', g.id)
  link.searchParams.set('strategy', s.end + '.' + s.rock)
  return (
    <>
      <div className="score-context">
        <b>
          <Dot team={s.team} />
          {s.player}
        </b>
        <span>
          {score(e.entering)} · {e.hammer ? e.hammer + ' hammer' : 'Hammer unknown'}
        </span>
        <span>{remaining} left after this throw</span>
      </div>
      <div className="call-plan">
        {advice.priorCall && <small>Previous rock · {advice.priorCall}</small>}
        <h3>{plan?.title || 'Check the scoreboard'}</h3>
        {plan && <p>{plan.opening}</p>}
        <div>
          <b>Compare</b>
          <p>{option}</p>
        </div>
        <div>
          <b>Miss plan</b>
          <p>{miss}</p>
        </div>
      </div>
      {decision?.boardSummary || board?.summary ? (
        <small>Before the throw · {decision?.boardSummary || board.summary}</small>
      ) : (
        <small>No confirmed house layout. Check the target and available paths on replay.</small>
      )}
      {form?.attempts >= 3 && (
        <small>
          Earlier {form.family.toLowerCase()} calls by {s.player} · {pct(form.average)} average
          execution across {form.attempts} throws.
        </small>
      )}
      {advice.protected && (
        <details>
          <summary>Five-rock rule · Check the target</summary>
          <p>{guardRule}</p>
        </details>
      )}
      <ScoreLab key={s.team + '-' + e.number} g={g} e={e} team={s.team} />
      <div className="coach-verdict">
        <div className="spread wrap">
          <b>{s.called || 'Unknown call'}</b>
          <div className="row wrap">
            {decision && <span className={'verdict ' + decision.rating}>{decision.rating}</span>}
            {s.grade != null && <b>{pct(s.grade)} execution</b>}
          </div>
        </div>
        {decision?.reason && <p>{decision.reason}</p>}
        {decision?.alternative && <p>Alternative · {decision.alternative}</p>}
        <div className="spread wrap">
          {decision && (
            <small>
              {g.strategy.imported ? 'Original review' : 'Model review'} · {decision.certainty}{' '}
              certainty
            </small>
          )}
          {!offline && <CopyButton value={link.href}>Copy call link</CopyButton>}
        </div>
      </div>
    </>
  )
}

function Sources() {
  return (
    <details className="strategy-sources">
      <summary>Coaching sources &amp; assumptions</summary>
      <p>
        These practice suggestions apply to standard four-player curling. Adapt them to the curl, your
        team’s reliable shots and local rules. The examples and drills are Endwise’s interpretation.
      </p>
      {sources.map(([name, url, note]) => (
        <p key={name}>
          <a href={url} target="_blank" rel="noreferrer">
            {name} ↗
          </a>
          <br />
          {note}
        </p>
      ))}
      <p>{guardRule}</p>
      <p>
        Scored 2+ and gave up steals use completed ends with hammer. Stole and allowed 2+ use completed
        ends without hammer. Blanks count. Ends missing a result or hammer are excluded. Opening
        patterns use both labeled lead calls from each qualifying end.
      </p>
    </details>
  )
}

function Focus({ topics, select, s }) {
  const [index, setIndex] = useState(0)
  const topic = topics[index] || topics[0]
  return (
    <div className="takeaway">
      <div className="spread">
        <h4>{topic.title}</h4>
        {topics.length > 1 && (
          <button
            aria-label="Next coaching point"
            onClick={() => setIndex((index + 1) % topics.length)}
          >
            {index + 1} / {topics.length}
            <ChevronRight />
          </button>
        )}
      </div>
      <p>{topic.change}</p>
      <div className="row wrap">
        {topic.clips.map(({ shot, label }) => (
          <button key={shot.seq} onClick={() => select(shot)} aria-pressed={shot.seq === s?.seq}>
            <PlayCircle />
            {label} · E{shot.end} R{shot.rock}
          </button>
        ))}
      </div>
      <details key={topic.title}>
        <summary>Try it in practice</summary>
        <p>{topic.drill}</p>
      </details>
    </div>
  )
}

export function Coaching({ g, s, select, offline }) {
  const shots = g.ends.flatMap((e) => e.shots).filter(assigned)
  const active = s && assigned(s) ? s : shots[0]
  const team = active?.team ?? 'Red'
  const report = teamReport(g, team, g.strategy?.decisions)
  const end = g.ends.find((e) => e.number === active?.end)
  if (!active)
    return (
      <section className="block coach">
        <h3>
          <BookOpen /> Practice a game situation
        </h3>
        <p>Try a score and hammer combination while individual deliveries are unconfirmed.</p>
        <ScoreLab g={g} team={team} />
        <Sources />
      </section>
    )
  const chooseTeam = (t) => {
    if (t === team) return
    const next =
      teamReport(g, t, g.strategy?.decisions).topics[0].clips[0]?.shot ||
      shots.find((a) => a.team === t)
    if (next) select(next, false)
  }
  return (
    <>
      <section className="block coach">
        <div className="spread">
          <h3>
            <Target /> Team focus
          </h3>
          <div className="choices">
            {teams.map((t) => (
              <button
                key={t}
                aria-label={t + ' strategy'}
                aria-pressed={team === t}
                disabled={!shots.some((a) => a.team === t)}
                onClick={() => chooseTeam(t)}
              >
                <Dot team={t} />
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="coach-stats">
          {report.stats.map(([name, value]) => (
            <div key={name}>
              <strong>{value}</strong>
              <small>{name}</small>
            </div>
          ))}
        </div>
        <Focus topics={report.topics} key={team} select={select} s={s} />
      </section>
      <section className="block coach tactics">
        <div className="spread">
          <h3>
            <Crosshair /> At the broom
          </h3>
          <div className="row">
            <select
              aria-label="Strategy end"
              value={end.number}
              onChange={(ev) =>
                select(
                  shots.find((a) => a.end === +ev.target.value && a.team === team) ||
                    shots.find((a) => a.end === +ev.target.value),
                  false,
                )
              }
            >
              {g.ends
                .filter((e) => e.shots.some(assigned))
                .map((e) => (
                  <option key={e.number} value={e.number}>
                    End {e.number}
                  </option>
                ))}
            </select>
            <select
              aria-label="Strategy rock"
              value={active.seq}
              onChange={(ev) =>
                select(
                  shots.find((a) => a.seq === +ev.target.value),
                  false,
                )
              }
            >
              {end.shots.filter(assigned).map((a) => (
                <option key={a.seq} value={a.seq}>
                  R{a.rock} · {a.team}
                </option>
              ))}
            </select>
            <button className="icon" aria-label="Replay selected call" onClick={() => select(active)}>
              <PlayCircle />
            </button>
          </div>
        </div>
        <Practice g={g} s={active} e={end} offline={offline} />
        <Sources />
      </section>
    </>
  )
}
