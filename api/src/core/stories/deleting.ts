import type { PersonId, TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import { dropRecording } from '../media'
import type { Trash } from '../trash'

export interface DeletingNeeds {
  jobs: Pick<Jobs, 'readAloudOf'>
  trash: Pick<Trash, 'add'>
}

/** The turn's row takes everything made from it along. Its files are listed first, so none is left behind. */
export async function deleteTurn(tx: DatabasePort, turnId: TurnId, { jobs, trash }: DeletingNeeds): Promise<void> {
  const [turn] = await tx.query<{ path: string | null }>(
    'select audio_path as path from turn where id = $1 for update',
    [turnId],
  )
  const readAloud = await jobs.readAloudOf(tx, turnId)
  if (readAloud) await trash.add(tx, [readAloud.path])
  await tx.query('delete from turn where id = $1', [turnId])
  if (turn?.path) await dropRecording(tx, trash, turn.path)
}

/** Moves what someone told before having a login to their own account. */
export async function handOverStories(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query('update thread set teller_id = $2 where teller_id = $1', [from, to])
  await tx.query('update turn set author_id = $2 where author_id = $1', [from, to])
  await tx.query('update link set person_id = $2 where person_id = $1', [from, to])
}
