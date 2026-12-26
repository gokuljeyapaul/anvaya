import type { Input, PersonId, ThreadId, TurnId } from '@anvaya/shared'
import { hasOpenStory, mayHear } from '../../access/hearing'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'

export interface HintNeeds {
  db: DatabasePort
  jobs: Pick<Jobs, 'writtenDown' | 'soundsLikeItsOwn'>
}

/**
 * Whether a side sounds like a story of its own, before it is sent. It is only a hint: any doubt is a no, nothing is
 * kept of it, and nobody has to follow it.
 */
export async function sideHint({ db, jobs }: HintNeeds, writer: PersonId, asked: Input<'seeSideHint'>) {
  const about: string[] = []
  for (const { id, text } of await wordsForAi(db, writer, asked.threadId)) {
    const said = text ?? (await jobs.writtenDown(id))?.text
    if (said) about.push(said)
  }
  return about.length > 0 && jobs.soundsLikeItsOwn(writer, { about, side: asked.text })
}

/**
 * The question and the story, as far as the writer may hear them, and only from those who allowed AI when they said it
 * and still do.
 */
const wordsForAi = (db: DatabasePort, writer: PersonId, threadId: ThreadId) =>
  db.query<{ id: TurnId; text: string | null }>(
    `select turn.id, turn.text from turn join thread on thread.id = turn.thread_id
       join consent on consent.person_id = turn.author_id and consent.kind = 'ai_processing' and consent.granted
      where thread.id = $2 and turn.kind in ('question', 'story') and turn.with_ai and ${mayHear('$1')} and ${hasOpenStory}
      order by turn.created_at, turn.id`,
    [writer, threadId],
  )
