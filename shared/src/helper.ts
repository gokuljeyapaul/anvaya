import { z } from 'zod'
import { AudioId, LetterId, PendingId, PersonId, TurnId } from './ids'
import { Name } from './models'

/** One thing somebody does while they talk to the helper. */
export const HelperTurn = z.discriminatedUnion('kind', [
  /** The sound of what they said to it. `pendingId` is what waited for a yes on their screen when they spoke. */
  z.object({ kind: z.literal('said'), audioId: AudioId, pendingId: PendingId.nullable() }),
  /** Their own message, for somebody else. The helper never listens to it. */
  z.object({ kind: z.literal('recording'), audioId: AudioId }),
  /** Which of `choices` they mean. */
  z.object({ kind: z.literal('choice'), personId: PersonId }),
  z.object({ kind: z.literal('tap'), pendingId: PendingId, yes: z.boolean() }),
])
export type HelperTurn = z.infer<typeof HelperTurn>

/** Null once whoever it is from has closed their account. */
const from = Name.nullable()
/** Of a turn, or of a letter. */
export const HelperItem = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('letter'), id: LetterId, from }),
  z.object({ kind: z.enum(['question', 'story', 'reply']), id: TurnId, from }),
])
export type HelperItem = z.infer<typeof HelperItem>

export const HelperReply = z.object({
  /** What it says, for the screen. */
  says: z.string(),
  /** The same as an MP3, in base64. Null when nobody could read it aloud. */
  speech: z.string().nullable(),
  /** What it waits for. `nothing` when the conversation is over. */
  wants: z.enum(['words', 'recording', 'choice', 'yes', 'nothing']),
  choices: z.array(z.object({ personId: PersonId, name: Name, circleName: Name })),
  /** What goes after a yes. Play their recording to them first. */
  pending: z.object({ id: PendingId, kind: z.enum(['question', 'letter']), to: Name }).nullable(),
  news: z.array(HelperItem),
  /** What to open now, as if they had tapped it. */
  open: HelperItem.nullable(),
})
export type HelperReply = z.infer<typeof HelperReply>
