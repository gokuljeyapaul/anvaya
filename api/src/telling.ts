import type { TurnId } from '@anvaya/shared'
import type { Ports, Settings } from './anvaya-needs'
import { createMessages } from './core/messages'
import { saveEvent } from './events'
import type { EventKind } from './events'
import type { DatabasePort } from './integrations/ports'

/** Whatever somebody is told by email, and what is noted for it while something changes. */
export function createTelling({ database, email, signIn }: Ports, settings: Settings) {
  const messages = createMessages({ ...settings, db: database, email, signIn })
  /** While nobody sends email, nothing waits for the day somebody does. */
  const noteForEmail = async (tx: DatabasePort, kind: EventKind, thingId: string) => {
    if (email !== null) await saveEvent(tx, kind, thingId)
  }
  const noteLeft = async (tx: DatabasePort, turnId: TurnId) => {
    if (await messages.hasSomebodyToTell(tx, turnId)) await noteForEmail(tx, 'something_left', turnId)
  }
  return { messages, noteForEmail, noteLeft }
}
