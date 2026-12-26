import type { PersonId } from '@anvaya/shared'
import { ONLY_IF_OPENED } from '../../access/opened'
import { isClosedFile } from '../../access/safe'
import { startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { createClosedFiles } from './closed-files'
import type { Due } from './closed-files'
import type { Looking } from './looking'
import { contentOf, holdThing, readThing, whatHolds } from './things'
import type { SharedFile, Which } from './things'
import { readersOf, watched } from './watched'

const OPEN = ['fine', 'reported']

/** Closes a file wherever it is, whoever shared it, and undoes that. */
export function createEverywhere(db: DatabasePort, looking: Looking, linkSecret: string, now: () => Date) {
  const closed = createClosedFiles(db)

  /** Closes it until it was looked at again, unless it is as it should be. Held first: it may just be shared somewhere else. */
  async function follow(which: Which, isOpen: boolean): Promise<void> {
    await db.transaction(async (tx) => {
      await holdThing(tx, which)
      const thing = await readThing(tx, which)
      if (!thing) return
      const paths = thing.files.map(({ path }) => path)
      const opens = isOpen && !(await createClosedFiles(tx).isReportedHere(paths, thing))
      const content = await contentOf(linkSecret, thing)
      await watched(tx, which, now(), () =>
        tx.query(
          `update safety_check set status = 'checking', about = null, opened_at = ${ONLY_IF_OPENED}, content = $2, pending = $3::jsonb, attempts = 0,
                began_at = now(), next_try_at = now(), closed_since = case when status = 'fine' then now() else closed_since end
          where ${which.kind}_id = $1 and status = any($4) and coalesce(about, 'child_sexual') = 'child_sexual'`,
          [which.id, content, JSON.stringify(thing), opens ? ['held', 'unsure'] : OPEN],
        ),
      )
    })
  }

  /** A picture of somebody closes by itself, without a check of its own, so nothing else would tell their screens. */
  async function takeFacesOff(print: string): Promise<void> {
    await db.transaction(async (tx) => {
      const faces = await tx.query<{ id: PersonId }>(
        `select person.id from person join media on media.id = person.picture_id where media.print = $1 and ${isClosedFile}
          order by person.id`,
        [print],
      )
      for (const { id } of faces) await startAnew(tx, await readersOf(tx, { kind: 'person', id }))
    })
  }

  async function printOf(due: Due): Promise<string | null> {
    if (due.print !== null) return due.print
    const print = await looking.printAt(due.path)
    if (print !== null) await closed.notePrint(due.path, print)
    return print
  }

  async function askAbout(print: string, becauseOf: string): Promise<'open' | 'closed' | 'no answer'> {
    const known = await closed.find(print)
    if (known?.isSaidByTwo) await closed.setSuspected(print, 'closed')
    if (known?.isClosed) return 'closed'
    return known?.isSuspected ? lookStrictly(print, becauseOf) : 'open'
  }

  async function lookStrictly(print: string, becauseOf: string) {
    const seen = await looking.strictly(print, becauseOf)
    // Nobody shares it now. Whoever does later waits for that look.
    if (seen === null) return 'open'
    await closed.setSuspected(print, seen === 'fine' ? 'suspected' : 'unclear')
    if (seen === 'fine') return 'open'
    return seen === 'no answer' ? seen : 'closed'
  }

  /** False when somebody has to try again. */
  async function settle(due: Due): Promise<boolean> {
    const print = await printOf(due)
    // A recording from before there was a list of files, which nobody else has.
    if (print === null) return true
    const areAllFound = await looking.findCopies(print)
    const answer = await askAbout(print, due.becauseOf)
    // Nobody is looked at again for a picture of theirs: that is closed by itself.
    for (const which of await whatHolds(db, print)) await follow(which, answer === 'open')
    await takeFacesOff(print)
    return areAllFound && answer !== 'no answer'
  }

  const say = async (files: SharedFile[], note: (path: string) => Promise<void>) => {
    for (const { path } of files) await note(path)
  }

  return {
    /** An admin closes them for good. Without `about` for an order, which isn't about a child. */
    close: (files: SharedFile[], becauseOf: string, about: 'child_sexual' | null) =>
      say(files, (path) => closed.decide(path, becauseOf, 'closed', about)),
    /** An admin takes back what was said because of this thing, and only that. */
    open: (files: SharedFile[], becauseOf: string, about: 'child_sexual' | null) =>
      say(files, (path) => closed.decide(path, becauseOf, 'fine', about)),
    /** All that has to open or close because of that. */
    async settle(): Promise<void> {
      for (let due = await closed.takeDue(); due; due = await closed.takeDue()) {
        // What storage doesn't give now, it gives later.
        const isDone = await settle(due).catch(() => false)
        await closed.done(due, isDone)
      }
    },
  }
}
