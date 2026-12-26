import type { Circle, GatheringId, PersonId, Thread, ThreadId } from '@anvaya/shared'
import { askableIn, placesToAdd } from './askable'

/** What to begin asking with. */
export interface AskStart {
  personId?: string | undefined
  circleId?: string | undefined
  words?: string | undefined
  /** They came from the page of this child. */
  childId?: string | undefined
  /** One more question in a gathering that they began. Give its circle too. */
  gatheringId?: string | undefined
  /** The thread that made them ask. The new question remembers it. Give its circle too. */
  startedFrom?: string | undefined
  /** A thread that still waits, to ask somebody else the same. */
  insteadOf?: string | undefined
}

/** Whom they can ask. `before` is the thread that somebody else is asked instead of. */
export function placesFor(circles: Circle[], me: PersonId, start: AskStart, before: Thread | null) {
  // What belongs to a conversation stays in its circle.
  const belongs = start.gatheringId !== undefined || start.startedFrom !== undefined
  const circleId = before?.circleId ?? (belongs ? start.circleId : undefined)
  const here = circles.filter(({ id }) => circleId === undefined || id === circleId)
  const people = here.flatMap((circle) => askableIn(circle, me))
  return {
    people: people.filter(({ personId }) => personId !== before?.teller.personId),
    addTo: placesToAdd(here, me),
    instead: before?.turns.find(({ kind }) => kind === 'question') ?? null,
  }
}

export const belongsTo = ({ gatheringId, startedFrom }: AskStart) => ({
  ...(gatheringId !== undefined && { gatheringId: gatheringId as GatheringId }),
  ...(startedFrom !== undefined && { startedFrom: startedFrom as ThreadId }),
})
