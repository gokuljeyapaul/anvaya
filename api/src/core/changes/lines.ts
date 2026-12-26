import type { PersonId } from '@anvaya/shared'
import { createCounting, networkLimits } from '../../access/counting'
import { signedWith } from '../../access/secret-token'
import type { DatabasePort, LivePort, SignInPort, WhichLines } from '../../integrations/ports'

const LONGEST_MS = 60 * 60 * 1000
/** From one internet connection. A whole wedding may sit behind one. */
const OPENED_AN_HOUR = 600
/** Each is one request to somebody else, and a run of the Worker may only make so many. */
const MOST_AT_ONCE = 500
/** Of those, for ending lines. So neither these nor the rings keep the others waiting for ever. */
const MOST_ENDED_AT_ONCE = 250
/** Nobody waits longer than this for a line, whatever holds it. */
const PATIENCE_MS = 2000

export interface LinesNeeds {
  db: DatabasePort
  /** Null when there are none. Then screens ask often. */
  live: LivePort | null
  linkSecret: string
  report: (error: unknown) => void
}

/** The live lines of open screens. They hear that there is something to ask for, and never what. */
export function createLines({ db, live, linkSecret, report }: LinesNeeds) {
  const counting = createCounting({ db, linkSecret })
  const nameOf = (personId: PersonId) => signedWith(linkSecret, `line/of/${personId}`)
  const sessionOf = (sessionToken: string) => signedWith(linkSecret, `line/session/${sessionToken}`)

  /**
   * The session is over by now, whatever becomes of this. It is written down first, and only forgotten once the line has
   * ended. Until then every minute tries again, and nobody rings there.
   */
  async function hangUp(personId: PersonId, which: WhichLines): Promise<void> {
    if (!live) return
    const [name, sessions] = [await nameOf(personId), await fingerprinted(which)]
    const noted = db.query<Late>(`insert into hang_up (name, which) values ($1, $2) returning id::text, name, which`, [
      name,
      JSON.stringify(sessions),
    ])
    const [late] = await noted.catch(() => [])
    const isLeft = (await end(live, [late ?? { id: null, name, which: sessions }])).size > 0
    if (isLeft || !late) report(new Error('A live line could not be ended at once'))
  }

  /** Those that should have ended before: of these names, or of everybody. `left` is the names where one is left. */
  async function endLate(live: LivePort, names: string[] | null): Promise<{ left: Set<string>; asked: number }> {
    const late = await db.query<Late>(
      `select id::text, name, which from hang_up where $1::text[] is null or name = any($1::text[]) order by hang_up.id`,
      [names],
    )
    const now = late.slice(0, MOST_ENDED_AT_ONCE)
    const failed = await end(live, now)
    const later = late.slice(MOST_ENDED_AT_ONCE).map(({ name }) => name)
    return { left: new Set([...failed, ...later]), asked: now.length }
  }

  async function end(live: LivePort, late: Late[]): Promise<Set<string>> {
    const left = await whereItFailed(late, ({ name, which }) => live.hangUp(name, which))
    const ended = late.flatMap((one) => (left.has(one) || one.id === null ? [] : [one.id]))
    if (ended.length > 0) {
      // Whoever ends the same one just now forgets it as well, so nobody waits for anybody here.
      await db
        .query(
          `delete from hang_up where id in (
             select id from hang_up where id = any($1::bigint[]) order by id for update skip locked)`,
          [ended],
        )
        .catch(report)
    }
    return new Set([...left].map(({ name }) => name))
  }

  async function fingerprinted(which: WhichLines): Promise<WhichLines> {
    if (which === 'all') return which
    return 'session' in which ? { session: await sessionOf(which.session) } : { allBut: await sessionOf(which.allBut) }
  }

  /** Never stops anybody from signing out. */
  async function ownerOf(findLogin: () => Promise<string | undefined>): Promise<PersonId | null> {
    try {
      const loginId = await findLogin()
      if (loginId === undefined) return null
      const [owner] = await db.query<{ id: PersonId }>('select id from person where login_id = $1', [loginId])
      return owner?.id ?? null
    } catch {
      report(new Error('Nobody knows whose live line has to end'))
      return null
    }
  }

  return {
    areThere: live !== null,
    /** Takes the token of a session, never what we made of it. */
    hangUp,

    /**
     * Rings whoever has something to hear and wasn't rung for it yet: these people, or everybody. Only afterwards is it
     * noted, so it may ring twice, but is never forgotten. Whoever couldn't be reached is tried again every minute.
     */
    async ring(people: readonly PersonId[] | 'everybody'): Promise<void> {
      if (!live) return
      const waiting = await db.query<{ personId: PersonId; ids: string[] }>(
        `select person_id as "personId", array_agg(id::text) as ids from change
          where rung_at is null and ($1::uuid[] is null or person_id = any($1::uuid[]))
          group by person_id order by min(id) limit ${String(MOST_AT_ONCE)}`,
        [people === 'everybody' ? null : people],
      )
      const named = await Promise.all(waiting.map(async (one) => ({ ...one, name: await nameOf(one.personId) })))
      // First what should have ended before, or a line that was signed out would ring as well.
      const { left, asked } = await endLate(live, people === 'everybody' ? null : named.map(({ name }) => name))
      if (waiting.length === 0) return
      const now = named.slice(0, MOST_AT_ONCE - asked)
      const missed = await whereItFailed(now, async ({ name }) => {
        if (left.has(name)) throw new Error('A line there has yet to end')
        await live.ring(name)
      })
      const idsOf = (isMissed: boolean) => now.filter((one) => missed.has(one) === isMissed).flatMap(({ ids }) => ids)
      // Whoever else notes the same just now has rung as well, so nobody waits for anybody here.
      await db.query(
        `update change set ring_failed = id = any($2::bigint[]), rung_at = case when id = any($1::bigint[]) then now() end
          where id in (select id from change where id = any($1::bigint[] || $2::bigint[]) and rung_at is null
                        order by id for update skip locked)`,
        [idsOf(false), idsOf(true)],
      )
    },

    /** For somebody who has just shown who they are, for an hour at most. */
    async open(
      request: Request,
      { personId, sessionToken, address }: { personId: PersonId; sessionToken: string; address: string },
    ): Promise<Response | 'not_ready' | 'too_many_tries'> {
      if (!live) return 'not_ready'
      if (!(await counting.take(networkLimits('line', OPENED_AN_HOUR, address), 'hour'))) return 'too_many_tries'
      const [name, session] = [await nameOf(personId), await sessionOf(sessionToken)]
      try {
        return await inTime(live.accept(request, { name, session, endsAt: Date.now() + LONGEST_MS }))
      } catch {
        // Such as when the objects' free day is used up. Screens go on by asking often.
        return 'not_ready'
      }
    },

    /** The same service, but with every session that it ends, its lines end too. So nobody has to think of them. */
    endedWith(signIn: SignInPort): SignInPort {
      if (!live) return signIn
      const more: Pick<SignInPort, 'endSession' | 'endSessions'> = {
        async endSession(sessionToken) {
          // Afterwards nobody could say any more whose it was.
          const owner = await ownerOf(async () => (await signIn.loginFor(sessionToken))?.loginId)
          await signIn.endSession(sessionToken)
          if (owner) await hangUp(owner, { session: sessionToken })
        },
        async endSessions(loginId, but) {
          await signIn.endSessions(loginId, but)
          const owner = await ownerOf(() => Promise.resolve(loginId))
          if (owner) await hangUp(owner, but === undefined ? 'all' : { allBut: but })
        },
      }
      return Object.assign(Object.create(signIn) as SignInPort, more)
    },
  }
}

export type Lines = ReturnType<typeof createLines>

/** A line that has to end. Without a number it couldn't be written down. */
interface Late {
  id: string | null
  name: string
  which: WhichLines
}

/** All at once, and each for only so long. */
async function whereItFailed<One>(all: One[], ask: (one: One) => Promise<void>): Promise<Set<One>> {
  const asked = await Promise.allSettled(all.map((one) => inTime(ask(one))))
  return new Set(all.filter((_, i) => asked[i]?.status === 'rejected'))
}

async function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('A live line took too long to answer'))
    }, PATIENCE_MS)
  })
  return Promise.race([work, late]).finally(() => {
    clearTimeout(timer)
  })
}
