import { EmailFailed } from '../integrations/ports'
import type { DatabasePort } from '../integrations/ports'
import { finishEvent, retryEvent, setAsideStuck, takeEvent } from './queue'
import type { EventKind, HappenedEvent } from './queue'

export { isUnderWay, saveEvent } from './queue'
export type { EventKind } from './queue'

export interface EventsNeeds {
  db: DatabasePort
  /** What to do about each kind. May be called twice for the same thing, so it must not mind. */
  handlers: Record<EventKind, (thingId: string) => Promise<void>>
  report: (error: unknown) => void
}

/** Works through what has happened, in order. Never throws. Owns: event. */
export function createEvents({ db, handlers, report }: EventsNeeds): { tick: () => Promise<void> } {
  async function attempt(event: HappenedEvent): Promise<void> {
    try {
      await handlers[event.kind](event.thingId)
      await finishEvent(db, event)
    } catch (error) {
      const isLast = await retryEvent(db, event, error instanceof EmailFailed ? error.next : 'retry')
      // The original error may name a file, and so its owner.
      const outcome = isLast ? 'was set aside' : 'will be tried again'
      report(new Error(`Event ${event.kind} ${outcome}: ${error instanceof Error ? error.name : 'unknown'}`))
    }
  }

  return {
    async tick() {
      try {
        for (const kind of await setAsideStuck(db)) report(new Error(`Event ${kind} was set aside: Interrupted`))
        // One that fails waits for a later time, so this always ends.
        for (let event = await takeEvent(db); event; event = await takeEvent(db)) await attempt(event)
      } catch (error) {
        report(error)
      }
    },
  }
}
