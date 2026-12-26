import type { CircleId, GatheringId, Input, PersonId, ThreadId, Turn, TurnId } from '@anvaya/shared'
import { hasOpenStory } from '../../access/hearing'
import { stillMay } from '../../access/still-may'
import type { DatabasePort } from '../../integrations/ports'
import type { Refusal } from '../media'
import type { Describe } from './describing'
import { holdGathering } from './holding'
import { findThread } from './threads'
import { createTurns } from './turns'
import type { Said, TurnsNeeds } from './turns'

/** By one person in one gathering. */
export const SIDES_MAX = 5

/** What people add to a story without being asked. Each side is a thread of its own, with a story and no question. */
export function createSides(needs: TurnsNeeds & { db: DatabasePort }, describe: Describe) {
  const { db } = needs
  const { addTurn, readSaid, mayUse, looked } = createTurns(needs)

  return {
    /** Null when the recording never arrived, or is used already. Sent again it is the same side. */
    async addSide(
      teller: PersonId,
      { threadId, said }: Input<'addSide'>,
    ): Promise<{ turn: Turn; isNew: boolean } | Refusal | 'not_found' | 'no_story_yet' | 'sides_full' | null> {
      const content = await readSaid(teller, said)
      if (!content || typeof content === 'string') return content
      const added = await db.transaction(async (tx) => {
        if (!(await stillMay(tx, teller, 'add_side', { kind: 'thread', id: threadId }))) return 'not_found'
        await holdGathering(tx, threadId)
        const [to] = await tx.query<Beside>(
          `select circle_id as "circleId", asked_by as "askedBy", gathering_id as "gatheringId",
                  coalesce(told_under, id) as "toldUnder",
                  ${hasOpenStory} as "isOpen" from thread where id = $1`,
          [threadId],
        )
        if (!to) return 'not_found'
        const before = await sentBefore(tx, teller, threadId, content)
        if (before) return { ...before, isNew: false }
        if (!to.isOpen) return 'no_story_yet'
        if ((await countSides(tx, teller, to.gatheringId)) >= SIDES_MAX) return 'sides_full'
        if (!(await mayUse(tx, content))) return null
        const [side] = await tx.query<{ id: ThreadId }>(
          `insert into thread (circle_id, asked_by, teller_id, gathering_id, side_of, told_under)
           values ($1, $2, $3, $4, $5, $6)
           returning id`,
          [to.circleId, to.askedBy, teller, to.gatheringId, threadId, to.toldUnder],
        )
        if (!side) throw new Error('An insert returned no id')
        const turn = { threadId: side.id, authorId: teller, kind: 'story', isConfirmed: true, ...content } as const
        return { id: await addTurn(tx, turn), threadId: side.id, isNew: true }
      })
      if (!added || typeof added === 'string') return added
      await looked(added)
      const { turns } = (await findThread(db, teller, added.threadId, describe)) ?? { turns: [] }
      const turn = turns.find(({ id }) => id === added.id)
      return turn ? { turn, isNew: added.isNew } : 'not_found'
    },
  }
}

interface Beside {
  circleId: CircleId
  askedBy: PersonId
  gatheringId: GatheringId
  toldUnder: ThreadId
  isOpen: boolean
}

/** A recording is one side wherever that went meanwhile. The same words are, beside the same story. */
async function sentBefore(tx: DatabasePort, teller: PersonId, threadId: ThreadId, { recording, text }: Said) {
  const [turn] = await tx.query<{ id: TurnId; threadId: ThreadId }>(
    `select turn.id, thread.id as "threadId" from turn join thread on thread.id = turn.thread_id
      where turn.author_id = $1 and turn.kind = 'story'
        and not exists (select 1 from turn asked where asked.thread_id = thread.id and asked.kind = 'question')
        and (turn.audio_path = $3 or (thread.side_of = $2 and turn.text = $4)) limit 1`,
    [teller, threadId, recording?.path ?? null, text],
  )
  return turn
}

async function countSides(tx: DatabasePort, teller: PersonId, gatheringId: GatheringId): Promise<number> {
  const [counted] = await tx.query<{ sides: number }>(
    `select count(*)::int as sides from thread join turn on turn.thread_id = thread.id
      where thread.gathering_id = $1 and turn.author_id = $2 and turn.kind = 'story'
        and not exists (select 1 from turn asked where asked.thread_id = thread.id and asked.kind = 'question')`,
    [gatheringId, teller],
  )
  return counted?.sides ?? 0
}
