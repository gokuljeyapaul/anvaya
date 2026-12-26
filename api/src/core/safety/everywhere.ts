import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { createClosedFiles } from './closed-files'
import type { Due } from './closed-files'
import type { Looking } from './looking'
import { contentOf, holdThing, readThing, whatHolds } from './things'
import type { SharedFile, Which } from './things'

const OPEN = ['fine', 'reported']

/** Closes a file wherever it is, whoever shared it, and undoes that. */
export function createEverywhere(db: DatabasePort, looking: Looking, linkSecret: string) {
  const closed = createClosedFiles(db)

  /** Closed until it was looked at again. */
  async function lookAnew(which: Which, was: string[]): Promise<void> {
    await db.transaction(async (tx) => {
      await holdThing(tx, which)
      const thing = await readThing(tx, which)
      if (!thing) return
      await tx.query(
        `update safety_check set status = 'checking', about = null, content = $2, pending = $3::jsonb, attempts = 0,
                began_at = now(), next_try_at = now(), closed_since = case when status = 'fine' then now() else closed_since end
          where ${which.kind}_id = $1 and status = any($4) and coalesce(about, 'child_sexual') = 'child_sexual'`,
        [which.id, await contentOf(linkSecret, thing), JSON.stringify(thing), was],
      )
    })
  }

  async function settle(due: Due): Promise<void> {
    const { print, becauseOf } = due
    const known = await closed.find(print)
    let isAnswered = true
    let isOpen = !known?.isClosed
    if (known && !known.isClosed && known.isSuspected) {
      const verdict = await looking.strictly(print, becauseOf).catch(() => null)
      isAnswered = verdict !== null
      isOpen = verdict === 'fine'
      await closed.noteStrictLook(print, isOpen)
    }
    // Nobody is looked at again for a picture of theirs: that is closed by itself.
    for (const which of await whatHolds(db, print))
      await lookAnew(which, isOpen ? ['held', 'unsure', 'disputed'] : OPEN)
    await closed.done(due, isAnswered)
  }

  const say = async (files: SharedFile[], note: (print: string) => Promise<void>) => {
    for (const file of files) await note(await looking.printOf(file))
    // Whatever was shared before anybody knew its fingerprint.
    for (const file of files) await looking.findCopies(file)
  }

  return {
    /** Somebody said that these are sexual with a child. */
    suspect: (files: SharedFile[], becauseOf: string, by: PersonId, isSaidByTwo: boolean) =>
      say(files, (print) => closed.suspect(print, becauseOf, by, isSaidByTwo)),
    /** An admin closes them for good. Without `about` for an order, which makes no child case. */
    close: (files: SharedFile[], becauseOf: string, about: 'child_sexual' | null) =>
      say(files, (print) => closed.decide(print, becauseOf, 'closed', about)),
    /** An admin takes back what was said because of this thing, and only that. */
    open: (files: SharedFile[], becauseOf: string, about: 'child_sexual' | null) =>
      say(files, (print) => closed.decide(print, becauseOf, 'fine', about)),
    /** All that has to open or close because of that. */
    async settle(): Promise<void> {
      for (let due = await closed.takeDue(); due; due = await closed.takeDue()) await settle(due)
    },
  }
}
