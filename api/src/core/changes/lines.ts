import type { PersonId } from '@anvaya/shared'
import { createCounting, networkLimits } from '../../access/counting'
import { signedWith } from '../../access/secret-token'
import type { DatabasePort, LivePort, SignInPort, WhichLines } from '../../integrations/ports'

const LONGEST_MS = 60 * 60 * 1000
/** From one internet connection. A whole wedding may sit behind one. */
const OPENED_AN_HOUR = 600
/** Each is one request to somebody else, and a run of the Worker may only make so many. */
const MOST_AT_ONCE = 500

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

  /** The session is over by now, whatever becomes of this. A line that stays says nothing, and ends within the hour. */
  async function hangUp(personId: PersonId, which: { session: string } | { allBut: string } | 'all'): Promise<void> {
    if (!live) return
    try {
      await live.hangUp(await nameOf(personId), await fingerprinted(which))
    } catch {
      report(new Error('A live line could not be ended at once'))
    }
  }

  async function fingerprinted(which: WhichLines): Promise<WhichLines> {
    if (which === 'all') return which
    return 'session' in which ? { session: await sessionOf(which.session) } : { allBut: await sessionOf(which.allBut) }
  }

  async function hangUpFor(loginId: string, which: WhichLines): Promise<void> {
    const [owner] = await db.query<{ id: PersonId }>('select id from person where login_id = $1', [loginId])
    if (owner) await hangUp(owner.id, which)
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
      if (waiting.length === 0) return
      const named = await Promise.all(waiting.map(async (one) => ({ ...one, name: await nameOf(one.personId) })))
      const names = named.map(({ name }) => name)
      const missed = new Set(await live.ring(names).catch(() => names))
      const idsOf = (isMissed: boolean) =>
        named.filter(({ name }) => missed.has(name) === isMissed).flatMap(({ ids }) => ids)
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
        return await live.accept(request, { name, session, endsAt: Date.now() + LONGEST_MS })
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
          const login = await signIn.loginFor(sessionToken)
          await signIn.endSession(sessionToken)
          if (login) await hangUpFor(login.loginId, { session: sessionToken })
        },
        async endSessions(loginId, but) {
          await signIn.endSessions(loginId, but)
          await hangUpFor(loginId, but === undefined ? 'all' : { allBut: but })
        },
      }
      return Object.assign(Object.create(signIn) as SignInPort, more)
    },
  }
}

export type Lines = ReturnType<typeof createLines>
