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

/**
 * Everything someone said, for an account that closes. Only a question that somebody answered stays, because it is part
 * of their story. Gives back who else was in the threads that went.
 */
export async function forgetStoriesOf(tx: DatabasePort, person: PersonId, needs: ClosingNeeds): Promise<PersonId[]> {
  const threads = await tx.query<{ id: ThreadId }>(
    'select id from thread where $1 in (asked_by, teller_id) order by id for update',
    [person],
  )
  const threadIds = threads.map(({ id }) => id)
  await forgetTitlesOf(tx, person, threadIds)
  const said = await tx.query<{ id: TurnId }>(
    `select id from turn
      where author_id = $1 and thread_id = any($2::uuid[]) and (kind <> 'question' or not exists (
            select 1 from turn answer where answer.thread_id = turn.thread_id and answer.author_id <> $1))`,
    [person, threadIds],
  )
  await forgetTurns(
    tx,
    said.map(({ id }) => id),
    needs,
  )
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
      where id = any($1::uuid[]) and not exists (
            select 1 from turn join person author on author.id = turn.author_id
             where turn.thread_id = thread.id and author.name is not null)`,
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
