import type { PersonId } from '@anvaya/shared'
import { readConsents, setConsent } from './core/consent'
import { forgetConversationsOf } from './core/helper'
import { forgetWhatAiMadeOf } from './core/readings'
import type { Trash } from './core/trash'
import type { Modules } from './http/handlers'
import type { DatabasePort } from './integrations/ports'
import type { Jobs } from './jobs'

interface ConsentNeeds {
  db: DatabasePort
  jobs: Pick<Jobs, 'beginAgain'>
  trash: Trash
  wake: () => void
  background: (work: Promise<void>) => void
}

/** A no takes everything along that AI made, in one transaction. A yes has it made again. */
export function createConsent({ db, jobs, trash, wake, background }: ConsentNeeds): Modules['consent'] {
  const whatAiMadeOf = (tx: DatabasePort, personId: PersonId) => ({
    forget: async () => {
      await forgetConversationsOf(tx, personId)
      await forgetWhatAiMadeOf(tx, trash, personId)
    },
    makeAgain: () => jobs.beginAgain(tx, personId),
  })
  return {
    see: (personId) => readConsents(db, personId),
    choose: async (personId, choice) => {
      await db.transaction((tx) => setConsent(tx, personId, choice, whatAiMadeOf(tx, personId)))
      background(trash.empty())
      wake()
    },
  }
}
