import type { Agreement, PersonId } from '@anvaya/shared'
import { isoTime } from '../time'
import { createBlocks } from './blocks'
import { createChecking } from './checking'
import type { CheckingNeeds } from './checking'
import { createReports } from './reports'
import type { ReportsNeeds } from './reports'
import { createTakingOut } from './taking-out'

export { CheckNeeded } from './checking'
export { TooLongToShare } from './looking'
export type { Checking } from './checking'
export { forgetSafetyOf, forgetTitlesOf, handOverSafety } from './forgetting'
export { addPerson } from './new-person'
export { isTakenOut } from './taking-out'
export type { Which } from './things'
export { contentOf, holdThing, readThing } from './things'
export { closeName } from './opening'
export { holdCheck } from './reports'

/**
 * Whatever others may see is looked at first, and what they say about it afterwards.
 * Owns: safety_check, safety_left, safety_look, safety_spending, report, block, taken_out, child_case.
 */
export function createSafety(needs: CheckingNeeds & Omit<ReportsNeeds, 'open' | 'look' | 'closeEverywhere'>) {
  const { db, messageMostSeconds, storyMostSeconds } = needs
  const checking = createChecking(needs)
  return {
    ...checking,
    limits: { messageSeconds: messageMostSeconds, storySeconds: storyMostSeconds },
    reports: createReports({
      ...needs,
      open: checking.open,
      look: (what) => checking.lookAgain(what),
      closeEverywhere: (files) => {
        checking.closeEverywhere(files)
      },
    }),
    blocks: createBlocks(db),
    takingOut: createTakingOut(db),

    async agreement(personId: PersonId): Promise<Agreement> {
      const [person] = await db.query<Agreement>(
        `select ${isoTime('agreed_at')} as "agreedAt" from person where id = $1`,
        [personId],
      )
      return person ?? { agreedAt: null }
    },
    agree: async (personId: PersonId): Promise<void> => {
      await db.query('update person set agreed_at = coalesce(agreed_at, now()) where id = $1', [personId])
    },
  }
}

export type Safety = ReturnType<typeof createSafety>
