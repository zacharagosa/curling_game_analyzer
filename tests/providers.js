// The isolated browser test exercises the real server without any outbound provider traffic.
import assert from 'node:assert/strict'
assert.equal(process.env.NODE_ENV, 'test')
globalThis.fetch = async (url, options) => {
  if (url.startsWith('https://www.googleapis.com/youtube/v3/videos?')) {
    if (url.endsWith('kagGYGfaphk'))
      return Response.json({
        items: [
          {
            snippet: {
              title: 'Graham League | Sheet 4 | Wed Dec 16',
              channelTitle: 'Test club',
              publishedAt: '2026-12-16',
              description: [
                'Early draw, 6:15 PM: Spengler vs. Rzonca',
                'Late draw, 8:30 PM: Mackintosh vs. Dicke',
                'Jump to a draw or an end:',
                '0:00 - Spengler vs. Rzonca',
                '25:46 - End 2',
                '41:50 - End 3',
                '1:01:05 - End 4',
                '1:17:05 - End 5',
                '1:34:25 - End 6',
                '1:53:26 - End 7',
                '2:24:24 - Mackintosh vs. Dicke',
                '2:54:19 - End 3',
                '3:10:32 - End 4',
                '3:25:48 - End 5',
                '3:57:32 - End 7',
                '4:12:41 - End 8',
              ].join('\n'),
            },
            contentDetails: { duration: 'PT4H59M24S' },
          },
        ],
      })
    if (url.endsWith('abcdefghijk')) return Response.json({ items: [] })
    return Response.json({
      items: [
        {
          snippet: {
            title: 'League draws',
            channelTitle: 'Test club',
            publishedAt: '2026-01-01',
            description: '0:00 - First draw\n2:24:34 - Second draw',
          },
          contentDetails: { duration: 'PT2H34M34S' },
        },
      ],
    })
  }
  const body = JSON.parse(options.body)
  if (url.startsWith('https://generativelanguage.googleapis.com/')) {
    assert.ok(url.endsWith('/models/gemini-4-neon:generateContent'))
    const [video] = body.contents[0].parts
    assert.equal(video.fileData.fileUri, 'https://www.youtube.com/watch?v=12345678901')
    assert.deepEqual(video.videoMetadata, { startOffset: '8674s', endOffset: '9274s', fps: 0.5 })
    const data = {
      scoreboardAtStart: 'Red 0 Yellow 0',
      scoreboardAtEnd: 'Unknown',
      changes: [],
      deliveries: [],
      limitations: 'Unclear times',
    }
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }],
      usageMetadata: { totalTokenCount: 100, promptTokenCount: 80 },
    })
  }
  assert.equal(url, 'https://api.openai.com/v1/responses')
  const stage = body.text.format.name
  if (stage !== 'film_review') {
    assert.equal(body.model, 'gpt-6.3-astra')
    if (stage !== 'grade') assert.ok(body.input[0].content.some((v) => v.type === 'input_image'))
    const test = {
      scout: {
        state: 'active_play',
        ends: [
          {
            start: 0,
            end: 60,
            direction: 'Away',
            observedHammer: 'Red',
            points: null,
            source: 'unknown',
            conceded: null,
            note: 'Test',
          },
        ],
      },
      detect: { throws: [{ at: 27, far: 40, color: 'Yellow', stick: false }] },
      broom: { called: 'Draw', callCategory: 'Draw', evidence: 'Button tap', confidence: 'High' },
      execution: {
        deliveryStart: 22,
        actual: 'Draw',
        category: 'Draw',
        before: null,
        after: null,
        shooter: 'Test',
        deliveredTeam: 'Yellow',
        upright: false,
        contact: 'none',
        resting: 'in_house',
        clipped: false,
        confidence: 'High',
      },
      grade: {
        grades: [{ rock: 1, grade: '100', confidence: 'High', why: 'Test', min: null, max: null }],
      },
    }[stage]
    assert.ok(test, stage)
    return Response.json({
      usage: { total_tokens: 12, input_tokens: 10 },
      output: [{ content: [{ type: 'output_text', text: JSON.stringify(test) }] }],
    })
  }
  assert.equal(body.text.format.name, 'film_review')
  assert.equal(body.model, 'gpt-6.3-astra')
  assert.equal(body.reasoning.effort, 'medium')
  assert.ok(!Object.hasOwn(body, 'temperature'))
  const data = {
    summary: 'Mixed timing evidence',
    caveat: 'Verify the overlay.',
    notes: [{ section: 1, text: 'Look at this first.' }],
  }
  return Response.json({
    usage: { total_tokens: 30, input_tokens: 25 },
    output: [{ content: [{ type: 'output_text', text: JSON.stringify(data) }] }],
  })
}
