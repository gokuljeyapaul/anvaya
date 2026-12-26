import type { CircleId, PersonId, ThreadId, TurnId } from '@anvaya/shared'
import { isWaiting } from '../../access/hearing'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { soundsOf } from '../../jobs'
import type { Jobs } from '../../jobs'
import { forgetRecordings } from '../media'
import { forgetReadingsOfTurns } from '../readings'
import { forgetTitlesOf } from '../safety'
import type { Trash } from '../trash'

export interface ClosingNeeds {
  jobs: Pick<Jobs, 'soundsOf'>
  trash: Pick<Trash, 'add'>
}

/** Every question, story and reply in a circle that closes, with everything made from them. */
export async function forgetStoriesIn(tx: DatabasePort, circleId: CircleId, needs: ClosingNeeds): Promise<void> {
  const threads = await tx.query<{ id: ThreadId }>(
    'select id from thread where circle_id = $1 order by id for update',
    [circleId],
  )
  await forgetThreads(
    tx,
    threads.map(({ id }) => id),
    needs,
  )
}

/** Whether a thread or a side of it has something by anybody else, as SQL over `thread`. */
const hasSomethingBy = (who: string) => `exists (
  select 1 from turn said join person author on author.id = said.author_id
   where ${who} and said.thread_id in (
     select thread.id union all select side.id from thread side where side.side_of = thread.id))`

/**
 * Everything someone said, for an account that closes. Only a question that somebody answered or added a side to stays,
 * because it is part of what they told. Gives back who else was in the threads that went.
 */
export async function forgetStoriesOf(tx: DatabasePort, person: PersonId, needs: ClosingNeeds): Promise<PersonId[]> {
  const threads = await tx.query<{ id: ThreadId }>(
    // With all that is around them, because what goes may be the last thing that kept a question there.
    `select id from thread where gathering_id in (
       select gathering_id from thread where $1 in (asked_by, teller_id)) order by id for update`,
    [person],
  )
  const threadIds = threads.map(({ id }) => id)
  await forgetTitlesOf(tx, person, threadIds)
  const forget = async (which: string) => {
    const said = await tx.query<{ id: TurnId }>(
      `select turn.id from turn join thread on thread.id = turn.thread_id
        where turn.author_id = $1 and thread.id = any($2::uuid[]) and ${which}`,
      [person, threadIds],
    )
    await forgetTurns(
      tx,
      said.map(({ id }) => id),
      needs,
    )
  }
  await forget(`turn.kind <> 'question'`)
  // Only now is it clear what each question still has.
  await moveSidesUp(tx, threadIds)
  await forget(`not ${hasSomethingBy('author.id <> $1')}`)
  await tx.query('delete from link where person_id = $1', [person])
  await tx.query('delete from heard where person_id = $1', [person])
  return forgetAbandoned(tx, threadIds, needs)
}

/** When somebody leaves a circle or is taken out. What they asked for a child never opens there, because they couldn't stop it any more. */
export async function forgetWaitingQuestionsOf(
  tx: DatabasePort,
  trash: ClosingNeeds['trash'],
  person: PersonId,
  circleId: CircleId,
): Promise<void> {
  const threads = await tx.query<{ id: ThreadId }>(
    `select id from thread where asked_by = $1 and circle_id = $2 and exists (
       select 1 from turn where turn.thread_id = thread.id and ${isWaiting('turn')}) order by id for update`,
    [person, circleId],
  )
  const ids = threads.map(({ id }) => id)
  // One of them may open before this change ends, as with what they shared.
  await whileWatched(
    tx,
    ids.map((id) => ({ kind: 'thread', id })),
    () => forgetThreads(tx, ids, { jobs: { soundsOf }, trash }),
  )
}

/** Threads in which nothing is left by anyone who is still here. Gives back who was in them. */
export async function forgetAbandoned(
  tx: DatabasePort,
  threadIds: ThreadId[],
  needs: ClosingNeeds,
): Promise<PersonId[]> {
  const abandoned = await tx.query<{ id: ThreadId; askedBy: PersonId; tellerId: PersonId }>(
    `select id, asked_by as "askedBy", teller_id as "tellerId" from thread
      where id = any($1::uuid[]) and not ${hasSomethingBy('author.name is not null')}`,
    [threadIds],
  )
  await forgetThreads(
    tx,
    abandoned.map(({ id }) => id),
    needs,
  )
  return abandoned.flatMap(({ askedBy, tellerId }) => [askedBy, tellerId])
}

async function forgetThreads(tx: DatabasePort, threadIds: ThreadId[], needs: ClosingNeeds): Promise<void> {
  const turns = await tx.query<{ id: TurnId }>('select id from turn where thread_id = any($1::uuid[])', [threadIds])
  await forgetTurns(
    tx,
    turns.map(({ id }) => id),
    needs,
  )
  await tx.query('delete from thread where id = any($1::uuid[])', [threadIds])
}

/**
 * What was added to a side whose story has gone belongs to whatever that was a side of, or nobody would know what it is
 * about. Every thread of the gathering is held by now.
 */
export async function moveSidesUp(tx: DatabasePort, threadIds: ThreadId[]): Promise<void> {
  const moved = await tx.query(
    `update thread side set side_of = gone.side_of from thread gone
      where side.side_of = gone.id and gone.side_of is not null and gone.id = any($1::uuid[])
        and not exists (select 1 from turn where thread_id = gone.id and kind = 'story')
      returning 1`,
    [threadIds],
  )
  if (moved.length > 0) await moveSidesUp(tx, threadIds)
}

/** Their files are listed first, while the rows that name them are still there. AI may be adding to them until then. */
async function forgetTurns(tx: DatabasePort, turnIds: TurnId[], { jobs, trash }: ClosingNeeds): Promise<void> {
  const turns = await tx.query<{ path: string | null }>(
    'select audio_path as path from turn where id = any($1::uuid[]) order by id for update',
    [turnIds],
  )
  await trash.add(tx, await jobs.soundsOf(tx, turnIds))
  await forgetReadingsOfTurns(tx, trash, turnIds)
  await tx.query('delete from turn where id = any($1::uuid[])', [turnIds])
  await forgetRecordings(
    tx,
    trash,
    turns.flatMap(({ path }) => path ?? []),
  )
}
