import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readShots, importedReview } from '../shared/import.js'
import { csv, editedGame, recalculate } from '../shared/curling.js'
import { timeline } from '../shared/timeline.js'
const data = [
  'Seq,End,Rock #,Team,Position,Player,Called Shot,Actual Shot,Verdict,Score (%),Confidence,Back-to-Hog (s),Hog-to-Hog (s),WP Before (%),WP After (%),WPA Red (%),WPA Shooter (%),Call Verdict,Call Reasoning,Clip Time,Clip URL,Edited,Reviewed,Note,Execution Reasoning',
  '1,1,1,YELLOW,Lead,Yellow Lead,Center guard,"Draw, light",Partial,50,Medium,3.8,20.9,55.81,55.63,-0.18,0.18,Good,"Target was ""top four""",0:11:02,https://www.youtube.com/watch?v=abcdefghijk&t=662,yes,no,,"Check\nline"',
  '2,1,2,RED,Lead,Red Lead,Hit,Miss,Missed,0,Low,,7.0,55.63,50,-5.63,-5.63,Poor,Marginal lane,0:11:44,https://youtu.be/abcdefghijk?t=704,no,yes,Replay,Wide',
].join('\r\n')
test('original CSV keeps quoted evidence, shot verdicts, zero grades, unknown splits and source WP', () => {
  const g = editedGame(readShots('\uFEFF' + data), {})
  const [first, second] = g.ends[0].shots
  assert.equal(first.player, 'Yellow Lead')
  assert.equal(first.edited, true)
  assert.equal(first.actual, 'Draw, light')
  assert.equal(first.why, 'Check\nline')
  assert.equal(first.at, 662)
  assert.equal(first.confidence, 'Med')
  assert.equal(g.strategy.decisions[1].reason, 'Target was "top four"')
  assert.equal(second.back, null)
  assert.equal(second.hog, 7)
  assert.equal(second.reviewed, true)
  assert.equal(second.grade, 0)
  assert.equal(g.summary.shooting.Red, 0)
  assert.equal(g.summary.score, null)
  assert.ok(Math.abs(first.wpAfter - 0.5563) < 1e-8)
  assert.equal(g.swings[0], 2)
  assert.equal(importedReview(g).cards[0].counts.Poor, 1)
  assert.ok(Math.abs(second.own + 0.0563) < 1e-8)
  assert.equal(second.note, 'Replay')
})
test('edited splits and review flags survive CSV without changing source grades', () => {
  const g = readShots(data)
  const changed = editedGame(g, { 662: { hog: 15.3, back: null, timingFlag: true } })
  const [s] = readShots(csv(changed)).ends[0].shots
  assert.equal(s.originalHog, 20.9)
  assert.equal(s.originalBack, 3.8)
  assert.equal(s.hog, 15.3)
  assert.equal(s.back, null)
  assert.equal(s.grade, 50)
  assert.equal(s.timingFlag, true)
  assert.equal(g.ends[0].shots[0].hog, 20.9)
})
test('reject conflicting records, unrelated videos, malformed grades and untrusted clip hosts', () => {
  for (const v of [
    data.replace('2,1,2,RED', '2,1,1,RED'),
    data.replace('youtu.be/abcdefghijk', 'youtu.be/zzzzzzzzzzz'),
    data.replace('Partial,50', 'Partial,43'),
    data.replace('www.youtube.com', 'youtube.com.evil.test'),
  ])
    assert.throws(() => readShots(v))
})
test('partial observations keep timing evidence and separate end swings from player impact', () => {
  const config = { quality: 'Quick', video: 'abcdefghijk', ends: 8, start: 0, end: 300, hammer: 'Red' }
  const shot = {
    end: 1,
    at: '0:01:30',
    far: '0:01:50',
    color: 'Red',
    called: 'Guard',
    actual: 'Long guard',
    direction: 'Away',
    evidence: 'Short of house',
    broom: 'Corner',
    confidence: 'Med',
  }
  const sections = [
    { start: 0, end: 60, scoreboardAtEnd: 'Red 0 Yellow 0 End 1', deliveries: [] },
    {
      start: 30,
      end: 180,
      scoreboardAtStart: 'Red 0 Yellow 0 End 1',
      scoreboardAtEnd: 'Red 1 Yellow 0 End 2',
      deliveries: [shot, shot, { ...shot, at: '0:05:01' }],
    },
    { start: 150, end: 300, scoreboardAtStart: 'Red 1 Yellow 0 End 2', deliveries: [] },
  ]
  const g = recalculate({ config, ends: timeline(sections, config) })
  assert.equal(g.summary.total, 1)
  assert.equal(g.summary.assigned, 0)
  assert.equal(g.summary.graded, 0)
  assert.equal(g.ends[0].points, 1)
  assert.equal(g.ends[1].hammer, 'Yellow')
  const s = g.ends[0].shots[0]
  assert.equal(s.rock, null)
  assert.equal(s.role, null)
  assert.equal(s.wpa, null)
  assert.equal(s.timingFlag, true)
  assert.equal(s.verdict, 'Ungraded')
  assert.equal(
    g.leaders.every((r) => !r.count),
    true,
  )
})

test('CSV replays start at delivery, preserve the analysis key and never compound an offset', async () => {
  const { replayCue } = await import('../shared/curling.js')
  const g = readShots(data)
  assert.equal(g.ends[0].shots[0].time, '0:11:01')
  const updated = editedGame(g, { 662: { replayStart: 659 } })
  const [a, b] = readShots(csv(updated)).ends[0].shots
  assert.equal(a.at, 662)
  assert.equal(a.time, '0:10:59')
  assert.equal(b.time, '0:11:43')
  const c = { quality: 'Standard', start: 400, end: 700 }
  assert.equal(replayCue(c, { at: 662 }), 656)
  assert.equal(replayCue(c, { at: 662, deliveryStart: 657.5 }), 656)
  assert.equal(replayCue(c, { at: 662, deliveryStart: 3 }), 656)
  assert.equal(replayCue(c, { at: 401 }), 400)
  assert.equal(replayCue(c, { at: 690 }, 'House'), 700)
  assert.equal(replayCue(c, { at: 662, marker: true }, 'Broom'), 662)
  const privateCopy = recalculate({
    ...g,
    config: { ...g.config, video: null, source: 'mp4', mediaOffset: 600 },
  })
  const restored = readShots(csv(privateCopy))
  assert.equal(restored.config.video, null)
  assert.equal(restored.ends[0].shots[0].time, '0:01:01')
  assert.match(restored.ends[0].shots[0].url, /^\/api\/games\/.*\/movie#t=61$/)
})
