import type { CircleId, Input, KeptWord, PersonId, TurnId, Understanding, WordId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { holdCircles, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'

interface KeptRow {
  id: WordId
  turnId: TurnId
  word: number
  /** Whether the person looking keeps it. */
  mine: boolean
}

const isMine = (viewer: string) =>
  `exists (select 1 from word_keeper where word_id = kept_word.id and person_id = ${viewer})`

/** The words a family keeps. Each one plays from the original recording. Owns: kept_word, word_keeper. */
export function createWords(db: DatabasePort, jobs: Pick<Jobs, 'understandingOf'>) {
  return {
    /** Null when that word was never said, or its story has just gone. Keeping it twice is the same as once. */
    async keep(
      keeper: PersonId,
      { turnId, word }: Input<'keepWord'>,
    ): Promise<{ word: KeptWord; isNew: boolean } | null> {
      const understanding = await jobs.understandingOf(db, turnId)
      if (!understanding?.transcript?.words[word]) return null
      const isNew = await db.transaction(async (tx) => {
        await holdCircles(tx, await circlesWith(tx, turnId))
        await mustStillBeHere(tx, keeper)
        // Written over with itself, so that nobody can let it go in between.
        const [kept] = await tx.query<{ id: WordId }>(
          `with told as (select id from turn where id = $1 for key share)
           insert into kept_word (turn_id, word) select id, $2::integer from told
           on conflict (turn_id, word) do update set word = excluded.word returning id`,
          [turnId, word],
        )
        if (!kept) return null
        const added = await tx.query(
          'insert into word_keeper (word_id, person_id) values ($1, $2) on conflict do nothing returning 1',
          [kept.id, keeper],
        )
        return added.length > 0
      })
      if (isNew === null) return null
      const [row] = await db.query<KeptRow>(
        `select id, turn_id as "turnId", word, ${isMine('$3')} as mine from kept_word where turn_id = $1 and word = $2`,
        [turnId, word, keeper],
      )
      const kept = row ? describe(row, understanding) : null
      return kept && { word: kept, isNew }
    },

    /** It stays while anybody else keeps it. */
    letGo(keeper: PersonId, wordId: WordId): Promise<void> {
      return db.transaction(async (tx) => {
        await tx.query('select 1 from kept_word where id = $1 for update', [wordId])
        await tx.query('delete from word_keeper where word_id = $1 and person_id = $2', [wordId, keeper])
        await forgetIfNobodys(tx, [wordId])
      })
    },

    /** The circle's words, oldest first, from stories this person may hear. */
    async ours(viewer: PersonId, circleId: CircleId): Promise<KeptWord[]> {
      const rows = await db.query<KeptRow>(
        `select kept_word.id, kept_word.turn_id as "turnId", kept_word.word, ${isMine('$2')} as mine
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
      return words
    },
  }
}

/** The one it was said in, or none when it has just gone. */
async function circlesWith(tx: DatabasePort, turnId: TurnId): Promise<CircleId[]> {
  const homes = await tx.query<{ id: CircleId }>(
    'select circle_id as id from thread join turn on turn.thread_id = thread.id where turn.id = $1',
    [turnId],
  )
  return homes.map(({ id }) => id)
}

/** For an account that closes. */
export async function forgetWordsOf(tx: DatabasePort, keeper: PersonId): Promise<void> {
  const theirs = await tx.query<{ id: WordId }>(
    `select id from kept_word where id in (select word_id from word_keeper where person_id = $1) order by id for update`,
    [keeper],
  )
  await tx.query('delete from word_keeper where person_id = $1', [keeper])
  await forgetIfNobodys(
    tx,
    theirs.map(({ id }) => id),
  )
}

async function forgetIfNobodys(tx: DatabasePort, wordIds: WordId[]): Promise<void> {
  await tx.query(
    `delete from kept_word where id = any($1::uuid[])
        and not exists (select 1 from word_keeper where word_id = kept_word.id)`,
    [wordIds],
  )
}

export type Words = ReturnType<typeof createWords>

function describe({ id, turnId, word, mine }: KeptRow, understanding: Understanding | null): KeptWord | null {
  const said = understanding?.transcript?.words[word]
  if (!said) return null
  const meaning = understanding.wordsWorthKeeping.find((suggestion) => suggestion.word === word)?.meaning ?? null
  return { id, turnId, ...said, meaning, mine }
}
