import type { PersonId, ThreadId } from '@anvaya/shared'
import { isWaiting } from '../../access/hearing'
import { wasOpened } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'

/** Whether their own question or story here has never been open to the other, or still waits. */
export const isFirstHeld = async (tx: DatabasePort, threadId: ThreadId, author: PersonId) =>
  (
    await tx.query(
      `select 1 from turn where thread_id = $1 and author_id = $2 and kind <> 'reply'
        and (not ${wasOpened({ kind: 'turn', id: 'turn.id' })} or ${isWaiting('turn')})`,
      [threadId, author],
    )
  ).length > 0
