import { z } from 'zod'
import { teams } from './curling.js'
import { calls, checkSequence } from './overhead.js'
import { directions } from './vision.js'

const position = z.object({ x: z.number().min(-22).max(7), y: z.number().min(-8).max(8) })
const board = z
  .array(position.extend({ color: z.enum(teams) }))
  .max(32)
  .nullable()
export const draftSchema = z.object({
  title: z.string().trim().max(150),
  video: z
    .string()
    .regex(/^[\w-]{11}$/)
    .nullable(),
  red: z.string().max(80),
  yellow: z.string().max(80),
  ends: z.int().min(1).max(12),
  sheet: z.int().min(1).max(99),
  start: z.int().min(0).max(86400),
  end: z.int().min(1).max(86400),
  rows: z
    .array(
      z.object({
        end: z.int().min(1).max(12),
        rock: z.int().min(1).max(16).nullable(),
        arrival: z.number().min(0).max(86400),
        departure: z.number().min(0).max(86400).nullish(),
        color: z.enum(teams),
        direction: z.enum(directions),
        before: board,
        after: board,
        call: z.enum(calls).nullable(),
        target: position.nullable(),
        checked: z.boolean(),
        final: z.boolean(),
      }),
    )
    .min(1)
    .max(192),
})
export function validateDraft(draft) {
  const { start, end, rows } = draft
  if (end <= start || rows.some((s) => s.arrival < start || s.arrival > end))
    return 'Check the time range for these shots.'
  if (
    rows.some(
      (s) =>
        s.departure != null &&
        (s.departure < start || s.arrival - s.departure < 9 || s.arrival - s.departure > 27),
    )
  )
    return 'Check the departure time.'
  if (
    rows.some(
      (row, i) =>
        i &&
        Math.max(start, Math.round(row.arrival) - 12) <=
          Math.max(start, Math.round(rows[i - 1].arrival) - 12),
    )
  )
    return 'Check for duplicate deliveries at the start of this range.'
  return checkSequence(rows)
}
