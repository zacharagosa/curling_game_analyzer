import React, { useState } from 'react'
import { PlayCircle } from 'lucide-react'
import { Dot, wp, pct, score, delta } from './common'
import { teams } from '../shared/curling'
import { hammerChoices, spotlights, stage } from '../shared/strategy'

export function EndComparison({ end }) {
  const deltas = hammerChoices(end)
  if (!deltas) return null
  return (
    <>
      <div className="grid2">
        {Object.entries(end.outcomes)
          .filter(([k]) => Math.abs(+k) <= 3 || +k === end.points)
          .sort(([a], [b]) => +a - +b)
          .map(([k, v]) => (
            <span key={k} className={+k === end.points ? 'selected' : ''}>
              {+k === 0 ? 'Blank' : (+k > 0 ? 'Red ' : 'Yellow ') + Math.abs(+k)} · {wp(v)}
            </span>
          ))}
      </div>
      <h4>What was at stake?</h4>
      <small>
        Change in win probability after each result. The force comparison uses the defending team’s
        perspective.
      </small>
      <table>
        <tbody>
          {Object.entries(deltas).map(([name, d]) => (
            <tr key={name}>
              <td>
                <Dot
                  team={
                    name.startsWith('Force') ? (end.hammer === 'Red' ? 'Yellow' : 'Red') : end.hammer
                  }
                />{' '}
                {name}
              </td>
              <td className={d < 0 ? 'negative' : 'positive'}>
                {d > 0 ? '+' : ''}
                {(d * 100).toFixed(1)} pp
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

export function Decisions({ g, select, current }) {
  const [risky, risk] = useState(false)
  const [team, setTeam] = useState('')
  const [end, setEnd] = useState('')
  const [view, setView] = useState('')
  const { decisions } = g.strategy
  const picks = spotlights(g, decisions)
  const choose = (s) => {
    select(s)
    const aside = document.querySelector('.sidebar')
    if (aside) aside.scrollTop = 0
  }
  const filter = (s) => {
    const d = decisions[s.seq]
    if (!d || (team && team !== s.team) || (end && s.end !== +end)) return false
    const questionable = ['Questionable', 'Poor'].includes(d.rating)
    if (risky && !questionable) return false
    if (view === 'spotlight') return picks.some((x) => x.shot.seq === s.seq)
    if (view === 'low') return d.certainty === 'Low'
    if (view === 'pressure') return s.leverageIndex >= 1.5
    if (view === 'made' || view === 'missed') {
      if (s.grade == null || d.certainty === 'Low') return false
      return view === 'made' ? questionable && s.grade >= 75 : !questionable && s.grade < 75
    }
    return true
  }
  const visible = g.ends.flatMap((e) => e.shots).filter(filter)
  return (
    <>
      {!!picks.length && (
        <details className="report-detail">
          <summary>Decision spotlights · {picks.length}</summary>
          <div className="block highlights">
            <small>
              Selected by decision rating, pressure and board evidence. Low-certainty calls are
              excluded.
            </small>
            {picks.map(({ shot, theme }) => (
              <button
                key={shot.seq}
                onClick={() => choose(shot)}
                aria-pressed={current?.seq === shot.seq}
              >
                <PlayCircle />
                <Dot team={shot.team} />
                <span>
                  E{shot.end} R{shot.rock} · {theme}
                  <small>
                    {shot.called || 'Unknown call'} · {pct(shot.grade)} execution
                  </small>
                </span>
                <span className={'verdict ' + decisions[shot.seq].rating}>
                  {decisions[shot.seq].rating}
                </span>
              </button>
            ))}
          </div>
        </details>
      )}
      <div className="block">
        <div className="spread">
          <h3>Decisions · {visible.length}</h3>
          <label>
            <input type="checkbox" checked={risky} onChange={(ev) => risk(ev.target.checked)} />{' '}
            Questionable / Poor
          </label>
        </div>
        <div className="decision-filters">
          <select aria-label="Decision team" value={team} onChange={(ev) => setTeam(ev.target.value)}>
            <option value="">Both teams</option>
            {teams.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select aria-label="Decision end" value={end} onChange={(ev) => setEnd(ev.target.value)}>
            <option value="">All ends</option>
            {g.ends.map((e) => (
              <option key={e.number} value={e.number}>
                End {e.number}
              </option>
            ))}
          </select>
          <select aria-label="Decision type" value={view} onChange={(ev) => setView(ev.target.value)}>
            <option value="">All decisions</option>
            <option value="spotlight">Spotlights</option>
            <option value="made">Risky call made</option>
            <option value="missed">Sound call missed</option>
            <option value="pressure">High leverage</option>
            <option value="low">Low certainty</option>
          </select>
        </div>
        {!visible.length && <p>No decisions match these filters.</p>}
      </div>
      {visible.map((s) => {
        const d = decisions[s.seq]
        return (
          <article key={s.seq} className="block">
            <button className="link" onClick={() => choose(s)}>
              <PlayCircle />E{s.end} · R{s.rock} · {s.player} · {d.rating}
            </button>
            <small>
              {score(s.entering)} · {stage(s)} · {s.called} → {s.actual} · {pct(s.grade)}
              {s.leverageIndex != null && ' · Leverage ' + s.leverageIndex.toFixed(2) + '×'}
              {s.own != null && ' · WPA ' + delta(s.own)}
            </small>
            <p>
              {d.caller} · {d.certainty} certainty {d.verified ? ' · Board verified' : ''}
              {d.form != null && ' · Prior form ' + wp(d.form)}
            </p>
            {d.objective && <strong>{d.objective}</strong>}
            <p>{d.reason}</p>
            {d.miss && <p>Miss plan · {d.miss}</p>}
            {d.alternative && <p>Alternative · {d.alternative}</p>}
          </article>
        )
      })}
    </>
  )
}
