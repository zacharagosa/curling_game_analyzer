// The isolated browser test exercises the real server without any outbound provider traffic.
import assert from 'node:assert/strict'
assert.equal(process.env.NODE_ENV, 'test')
globalThis.fetch = async (url, options) => {
  if (url.startsWith('https://www.googleapis.com/youtube/v3/videos?')) {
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
