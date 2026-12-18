import { astra } from '../shared/models.js'
import { countRequest, recordUsage } from './usage.js'
import { z } from 'zod'
import { setTimeout as pause } from 'node:timers/promises'
import { db, digest, movie } from './store.js'
import { videoClient } from './gemini.js'
import { frames } from './media.js'

export const models = (process.env.OPENAI_MODELS || 'gpt-5.4,gpt-5.4-mini,gpt-5-mini')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean)
export function client(g, signal, log, stats, profile = g.config.modelProfile) {
  const watch = g.config.source === 'youtube' ? videoClient(g, signal, log, stats, profile) : null
  const fast = g.config.quality !== 'Standard'
  const premium = profile === 'neon-astra'
  const order = premium ? astra : fast ? [...models.slice(1), models[0]] : models
  let last = 0
  return async function ask(name, schema, prompt, clip = null, exclude = [], budget = 8192) {
    if (clip && watch) return watch(name, schema, prompt, clip, budget)
    const json = z.toJSONSchema(schema, { target: 'draft-7' })
    delete json.$schema
    // Keep legacy request keys stable so interrupted games can reuse their cache.
    const cacheFields = [name, json, prompt, clip, order, exclude]
    const effort = premium ? 'medium' : 'low'
    if (premium) cacheFields.push(effort)
    if (clip && g.config.mediaOffset) cacheFields.push(g.config.mediaOffset)
    const key = digest(JSON.stringify(cacheFields))
    const hit = db.prepare('SELECT value FROM cache WHERE game=? AND key=?').get(g.id, key)
    signal.throwIfAborted()
    if (hit) {
      stats.hits++
      return JSON.parse(hit.value)
    }
    if (!process.env.OPENAI_API_KEY) throw Error('Set OPENAI_API_KEY on the server to run analysis.')
    const content = [{ type: 'input_text', text: prompt }]
    if (clip) {
      const offset = g.config.mediaOffset || 0
      const images = await frames(
        movie(g.config.upload),
        { ...clip, start: clip.start - offset, end: clip.end - offset },
        signal,
      )
      for (const frame of images) {
        content.push(
          { type: 'input_text', text: (frame.at + offset).toFixed(2) + 's' },
          {
            type: 'input_image',
            detail: 'high',
            image_url: 'data:image/jpeg;base64,' + frame.bytes.toString('base64'),
          },
        )
      }
    }
    let failure
    for (const model of order.filter((m) => !exclude.includes(m))) {
      for (let attempt = 0; attempt < 2; attempt++) {
        await pause(Math.max(0, last + 2100 - Date.now()), null, { signal })
        const body = {
          model,
          store: false,
          input: [{ role: 'user', content }],
          max_output_tokens: budget * (attempt + 1),
          text: { format: { type: 'json_schema', strict: true, name, schema: json } },
        }
        if (/^gpt-[56]|^o\d/.test(model)) body.reasoning = { effort }
        else body.temperature = 0
        countRequest(stats, name)
        log(
          name +
            ' · ' +
            model +
            (clip ? ' · ' + clip.start.toFixed(1) + '–' + clip.end.toFixed(1) + 's' : ''),
        )
        const response = await fetch('https://api.openai.com/v1/responses', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + process.env.OPENAI_API_KEY,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.any([signal, AbortSignal.timeout(300000)]),
        })
        last = Date.now()
        const data = await response.json()
        if (!response.ok) {
          failure = Error(
            'OpenAI ' +
              response.status +
              ' (' +
              model +
              '): ' +
              (data.error?.code || data.error?.type || response.statusText) +
              ' ' +
              (data.error?.param || ''),
          )
          if (
            [404, 429, 500, 502, 503, 504].includes(response.status) &&
            data.error?.code !== 'insufficient_quota'
          )
            break
          throw failure
        }
        recordUsage(stats, model, data.usage?.total_tokens, data.usage?.input_tokens, name)
        if (data.incomplete_details?.reason === 'max_output_tokens') {
          failure = Error('Output truncated during ' + name)
          continue
        }
        const text = data.output
          ?.flatMap((o) => o.content || [])
          .find((c) => c.type === 'output_text')?.text
        if (!text)
          throw Error('No structured response for ' + name + ' (' + (data.status || 'empty') + ').')
        const checked = schema.safeParse(JSON.parse(text))
        if (!checked.success) {
          failure = Error('Invalid ' + name + ' response: ' + checked.error.issues[0].message)
          continue
        }
        const value = { data: checked.data, model }
        db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?)').run(g.id, key, JSON.stringify(value))
        return value
      }
    }
    throw (
      failure || Error('Configure three distinct OPENAI_MODELS for an independent audit and tie-break.')
    )
  }
}
