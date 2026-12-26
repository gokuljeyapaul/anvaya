import { z } from 'zod'
import { ReportId } from './ids'

/** What may not reach a family. Words about oneself in `self_harm` are never held: their author is shown help. */
export const SafetyCategory = z.enum([
  'sexual',
  'child_sexual',
  'intimate',
  'violence',
  'threats',
  'self_harm',
  'fraud',
  'other',
])
export type SafetyCategory = z.infer<typeof SafetyCategory>

/**
 * What only its author hears about something that isn't there for anybody else. Left out once it is, unless there is
 * help to show. `waiting` is for money or for Sarvam. `too_long`
 * is kept, but longer than a story may be, or than one person's part of a day can check. `held` stays closed: they can take it back, change it.
 */
export const Check = z.object({
  status: z.enum(['checking', 'waiting', 'too_long', 'held', 'fine']),
  /** Only when it is `held` before others could ever see it. Null when nobody could look at it, or when we don't say. */
  about: SafetyCategory.nullable(),
  /** Show them where to find help, kindly, whatever the status. Nobody else is told. */
  help: z.boolean(),
})
export type Check = z.infer<typeof Check>

export interface Helpline {
  name: string
  /** As it is dialled. */
  number: string
}
/**
 * Whom somebody can call when `help` is true. Empty until the owners have agreed on it: docs/SAFETY.md, "For the
 * owners", 4. Screens show every one of them, and never a number of their own.
 */
export const HELPLINES: readonly Helpline[] = []

/** What can be reported. A `person` is their name and picture, a `circle` its name, a `thread` its title. */
export const SafetyThing = z.object({
  kind: z.enum(['post', 'letter', 'memory', 'turn', 'person', 'circle', 'thread']),
  id: z.uuid(),
})
export type SafetyThing = z.infer<typeof SafetyThing>

/** Something the reader reported. It stays hidden from them until they take the report back. */
export const Report = z.object({ id: ReportId, what: SafetyThing, reportedAt: z.iso.datetime() })
export type Report = z.infer<typeof Report>

/** That whatever they share is checked first, and by whom. Not the yes to AI, which is about everything else. */
export const Agreement = z.object({ agreedAt: z.iso.datetime().nullable() })
export type Agreement = z.infer<typeof Agreement>
