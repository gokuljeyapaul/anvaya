import type { CircleId, PersonId, ThreadId, TurnId } from '@anvaya/shared'
import { whileWatched } from '../../access/sight'
import { holdCircles } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import { dropRecording } from '../media'
import { forgetReadingsOfTurns } from '../readings'
import { forgetAbandoned, moveSidesUp } from './closing'
import type { ClosingNeeds } from './closing'
import { holdGathering } from './holding'

export interface DeletingNeeds extends ClosingNeeds {
  jobs: Pick<Jobs, 'readAloudOf' | 'soundsOf'>
  /** Of these people, removes whoever nothing needs any more. */
  forgetUnneeded: (tx: DatabasePort, personIds: PersonId[]) => Promise<void>
}

/** The turn's row takes everything made from it along. Its files are listed first, so none is left behind. */
export async function deleteTurn(
  tx: DatabasePort,
  turnId: TurnId,
  needs: DeletingNeeds,
): Promise<'deleted' | 'not_found'> {
  // Before the thread, as when a circle or an account closes, so the two can't wait for each other.
  const homes = await tx.query<{ id: CircleId }>(
    'select circle_id as id from thread where id = (select thread_id from turn where id = $1)',
    [turnId],
  )
  await holdCircles(
    tx,
    homes.map(({ id }) => id),
  )
  const [home] = await tx.query<{ id: ThreadId }>('select thread_id as id from turn where id = $1', [turnId])
  const around = home ? await holdGathering(tx, home.id) : []
  // One may have opened since can() ran. Then it belongs to its answer.
  const opened = await tx.query(
    `select 1 from turn where id = $1 and kind = 'question' and (opens_at is null or opens_at <= clock_timestamp())`,
    [turnId],
  )
  if (opened.length > 0) return 'not_found'
  const left = await whileWatched(tx, [{ kind: 'turn', id: turnId }], async () => {
    await forgetTurn(tx, turnId, needs)
    await moveSidesUp(tx, around)
    // A question whose asker has closed their account stayed only for this answer.
    return forgetAbandoned(tx, around, needs)
  })
  await needs.forgetUnneeded(tx, left)
  return 'deleted'
}

async function forgetTurn(tx: DatabasePort, turnId: TurnId, { jobs, trash }: DeletingNeeds): Promise<void> {
  const [turn] = await tx.query<{ path: string | null }>(
    'select audio_path as path from turn where id = $1 for update',
    [turnId],
  )
  const readAloud = await jobs.readAloudOf(tx, turnId)
  if (readAloud) await trash.add(tx, [readAloud.path])
  await forgetReadingsOfTurns(tx, trash, [turnId])
  await tx.query('delete from turn where id = $1', [turnId])
  if (turn?.path) await dropRecording(tx, trash, turn.path)
}

/** Moves what someone told before having a login to their own account. */
export async function handOverStories(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query('update thread set teller_id = $2 where teller_id = $1', [from, to])
  await tx.query('update turn set author_id = $2 where author_id = $1', [from, to])
  await tx.query('update link set person_id = $2 where person_id = $1', [from, to])
}
