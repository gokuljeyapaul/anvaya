import type { PersonId, SendId, ThreadId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { signedWith } from './secret-token'

/** For whatever makes the thing. Left out when the phone gave no id. */
export interface Sending {
  /** First in the transaction, before anything else is held. Ends it when the same was sent a moment ago. */
  begin: (tx: DatabasePort) => Promise<void>
  /** Last in the same transaction, so what was refused leaves nothing behind. */
  keep: (tx: DatabasePort, madeId: string) => Promise<void>
  /**
   * Always the same for this question, so its private link can be given once more although nobody ever wrote it down.
   * Another question never gets it, not even when the id comes again after we forgot it.
   */
  linkToken: (threadId: ThreadId) => Promise<string>
}

/** What came of it, or in words why nothing did. */
type Outcome = { id: string } | { thread: { id: string } } | object | string | null

/**
 * For the transaction that makes something. What the same phone sent a moment ago ends it, and what was refused leaves
 * nothing behind.
 */
export const onceOnly =
  <Made extends Outcome>(sending: Sending | undefined, make: (tx: DatabasePort) => Promise<Made>) =>
  async (tx: DatabasePort): Promise<Made> => {
    await sending?.begin(tx)
    const made = await make(tx)
    const id = idOf(made)
    if (id !== null) await sending?.keep(tx, id)
    return made
  }

function idOf(made: Outcome): string | null {
  if (typeof made !== 'object' || made === null) return null
  if ('id' in made) return made.id
  return 'thread' in made ? made.thread.id : null
}

export interface Sent {
  by: PersonId
  action: string
  /** All of it, as it was understood. */
  input: { sendId?: SendId | undefined }
}

interface Ways<Id extends string, Made, No> {
  make: (sending?: Sending) => Promise<Made | No>
  /** Null when it is gone. */
  seeAgain: (madeId: Id, sending: Sending) => Promise<Made | null>
}

export interface OnceNeeds {
  db: DatabasePort
  linkSecret: string
}

/** Nothing of its own is wrong: the first try got through while this one was on its way. */
class SentBefore extends Error {
  override name = 'SentBefore'
}

/** Makes one thing of what a phone sends twice, because the first answer never reached it. Owns: sent_once. */
export function createSentOnce({ db, linkSecret }: OnceNeeds) {
  async function send<Id extends string, Made extends object, No extends object | string | null>(
    sent: Sent,
    wasThere: () => void,
    { make, seeAgain }: Ways<Id, Made, No>,
  ): Promise<Made | No | 'already_sent' | 'not_found'> {
    const { by, input } = sent
    const { sendId } = input
    if (sendId === undefined) return make()
    const print = await signedWith(linkSecret, `sent/${by}/${sendId}/${sent.action}/${inOrder(input)}`)

    const find = async (on: DatabasePort) => {
      const [before] = await on.query<{ madeId: Id; print: string }>(
        'select made_id as "madeId", print from sent_once where person_id = $1 and send_id = $2',
        [by, sendId],
      )
      return before
    }
    /** Until the transaction ends, no other try goes on. It is no row, so nobody who holds a row can wait for it. */
    const hold = (tx: DatabasePort) =>
      tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`sent/${by}/${sendId}`])
    const sending: Sending = {
      async begin(tx) {
        await hold(tx)
        if (await find(tx)) throw new SentBefore()
      },
      async keep(tx, madeId) {
        await tx.query('insert into sent_once (person_id, send_id, print, made_id) values ($1, $2, $3, $4)', [
          ...[by, sendId, print, madeId],
        ])
      },
      linkToken: (threadId) => signedWith(linkSecret, `sent-link/${by}/${sendId}/${threadId}`),
    }
    const again = async (before: { madeId: Id; print: string }) => {
      if (before.print !== print) return 'already_sent'
      wasThere()
      return (await seeAgain(before.madeId, sending)) ?? 'not_found'
    }

    const before = await find(db)
    if (before) return again(before)
    const made = await make(sending).catch((error: unknown) => {
      if (error instanceof SentBefore) return null
      throw error
    })
    if (made !== null && idOf(made) !== null) return made
    // It may have been refused only because the first try, at the same moment, had used its files or the last of a day.
    const first = await db.transaction(async (tx) => {
      await hold(tx)
      return find(tx)
    })
    return first ? again(first) : (made as No)
  }

  return { send }
}
export type SentOnce = ReturnType<typeof createSentOnce>

/** The same for the same things, however the fields of the request are ordered. */
const inOrder = (input: object) =>
  JSON.stringify(Object.entries(input).toSorted(([one], [other]) => (one < other ? -1 : 1)))

/** For an account that closes. Its person may have to stay, without a name. */
export async function forgetSentOnce(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('delete from sent_once where person_id = $1', [person])
}
