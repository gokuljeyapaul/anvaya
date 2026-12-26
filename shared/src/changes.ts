import { z } from 'zod'

/** Something that has to go from every screen of this person. Never why, or who did it. */
export const Gone = z.object({
  kind: z.enum(['post', 'memory', 'letter', 'thread', 'turn', 'reading', 'word', 'circle']),
  id: z.uuid(),
})
export type Gone = z.infer<typeof Gone>

/** Always the same few fields, also when nothing has changed. */
export const Changes = z.object({
  /** Clear everything that others shared, whatever is in `gone`, and ask for it again. */
  startAnew: z.boolean(),
  /** What they could see before, and nothing else. The same one may be named twice. */
  gone: z.array(Gone),
  /** Something new can be seen. A screen finds it by asking as usual. */
  hasNew: z.boolean(),
  /** There is a live line to open. While it is false, ask every `askAgainInSeconds`. */
  live: z.boolean(),
  /** To send as `since` the next time. */
  next: z.string(),
  /** How long to wait before asking again while there is no live connection. */
  askAgainInSeconds: z.int().min(1),
})
export type Changes = z.infer<typeof Changes>
