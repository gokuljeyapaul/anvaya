import type { CircleId, Input, KeptWord, PersonId, TurnId, Understanding, WordId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'

interface KeptRow {
  id: WordId
  turnId: TurnId
  word: number
}

/** The words a family keeps. Each one plays from the original recording. Owns: kept_word. */
export function createWords(db: DatabasePort, jobs: Pick<Jobs, 'understandingOf'>) {
  return {
    /** Null when that word was never said. Keeping it twice is the same as once. */
    async keep(
      keeper: PersonId,
      { turnId, word }: Input<'keepWord'>,
    ): Promise<{ word: KeptWord; isNew: boolean } | null> {
      const understanding = await jobs.understandingOf(db, turnId)
      if (!understanding?.transcript?.words[word]) return null
      const added = await db.query(
        'insert into kept_word (turn_id, word, kept_by) values ($1, $2, $3) on conflict (turn_id, word) do nothing returning 1',
        [turnId, word, keeper],
      )
      const [row] = await db.query<KeptRow>(
        'select id, turn_id as "turnId", word from kept_word where turn_id = $1 and word = $2',
        [turnId, word],
      )
      const kept = row ? describe(row, understanding) : null
      return kept && { word: kept, isNew: added.length > 0 }
    },

    /** The circle's words, oldest first, from stories this person may hear. */
    async ours(viewer: PersonId, circleId: CircleId): Promise<{ words: KeptWord[] }> {
      const rows = await db.query<KeptRow>(
        `select kept_word.id, kept_word.turn_id as "turnId", kept_word.word
           from kept_word
           join turn on turn.id = kept_word.turn_id
           join thread on thread.id = turn.thread_id
          where thread.circle_id = $1 and ${mayHear('$2')}
          order by kept_word.created_at, kept_word.id`,
        [circleId, viewer],
      )
      const stories = new Map<TurnId, Understanding | null>()
      const words: KeptWord[] = []
      for (const row of rows) {
        if (!stories.has(row.turnId)) stories.set(row.turnId, await jobs.understandingOf(db, row.turnId))
        const word = describe(row, stories.get(row.turnId) ?? null)
        if (word) words.push(word)
      }
      return { words }
    },
  }
}

/** For an account that closes. */
export async function forgetWordsOf(tx: DatabasePort, keeper: PersonId): Promise<void> {
  await tx.query('delete from kept_word where kept_by = $1', [keeper])
}

export type Words = ReturnType<typeof createWords>

function describe({ id, turnId, word }: KeptRow, understanding: Understanding | null): KeptWord | null {
  const said = understanding?.transcript?.words[word]
  if (!said) return null
  const meaning = understanding.wordsWorthKeeping.find((suggestion) => suggestion.word === word)?.meaning ?? null
  return { id, turnId, ...said, meaning }
}
