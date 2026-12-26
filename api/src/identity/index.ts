import { isTooLong } from '@anvaya/shared'
import type { ChildId, Input, Person, PersonId } from '@anvaya/shared'
import type { Caller } from '../access/can'
import { hashToken } from '../access/secret-token'
import { lastChange } from '../access/way-in-changes'
import { VIEW_IS_OVER } from '../core/children'
import { addPerson } from '../core/safety'
import type { Checking } from '../core/safety'
import type { DatabasePort, SignedIn, SignInPort } from '../integrations/ports'

export interface Session {
  person: Person
  token: string
}

export interface IdentityNeeds {
  signIn: SignInPort
  db: DatabasePort
  report: (error: unknown) => void
  background: (work: Promise<void>) => void
  sendsEmail: boolean
  safety: Pick<Checking, 'mark' | 'settled'>
}

const PERSON = 'id, coalesce(wanted_name, name) as name, language, login_id is not null as joined'

/** Works out who is calling, and opens sessions. A null session means the details were not accepted. */
export function createIdentity({ signIn, db, report, background, sendsEmail, safety }: IdentityNeeds) {
  /** `began` is the number of the last change to anybody's ways in when they were checked. */
  async function enter({ loginId, sessionToken }: SignedIn, began: number): Promise<Session | null> {
    const found = await findPerson(db, loginId)
    if (found && found.changed <= began) return { person: found.person, token: sessionToken }
    // They have just closed their account, or their login was never made here, or what they came in with has just been
    // replaced or removed. None of these opens anything.
    await signIn.endSession(sessionToken)
    return null
  }

  return {
    sendsEmail,

    async identify(sessionToken: string | null): Promise<Caller> {
      const login = sessionToken === null ? null : await signIn.loginFor(sessionToken)
      return login && sessionToken !== null ? readCaller(db, login.loginId, sessionToken) : { kind: 'stranger' }
    },

    async signUp({ name, language, email, password }: Input<'signUp'>): Promise<Session | null> {
      const login = await signIn.signUp({ email, password })
      if (!login) return null
      try {
        const person = await db.transaction((tx) => addPerson(tx, safety, { loginId: login.loginId, name, language }))
        await safety.settled({ kind: 'person', id: person.id })
        return { person, token: login.sessionToken }
      } catch (error) {
        // A login without a person could never sign in, or sign up again.
        await signIn.removeLogin(login.loginId).catch(report)
        throw error
      }
    },

    async signIn(details: Input<'signIn'>, address: string): Promise<Session | null> {
      if (isTooLong(details.password)) return null
      const began = await lastChange(db)
      const login = await signIn.signIn(details, address)
      return login && enter(login, began)
    },

    /** For somebody who has shown who they are without us. Null when nobody uses this login any more. */
    async enterAs(loginId: string, began: number): Promise<Session | null> {
      return enter(await signIn.openSession(loginId), began)
    },

    /** After an account has closed. A login that somebody uses is never taken away. */
    async forgetLogin(loginId: string): Promise<void> {
      if (!(await findPerson(db, loginId))) await signIn.removeLogin(loginId)
    },

    async signOut(sessionToken: string | null): Promise<void> {
      if (sessionToken !== null) await signIn.endSession(sessionToken)
    },

    /** Answers at once whatever the email, so neither the reply nor its timing says who has an account. */
    requestPasswordReset(email: string): void {
      background(
        signIn.sendPasswordReset(email).catch((error: unknown) => {
          // The original error may name the address.
          report(new Error(`A password reset was not sent: ${error instanceof Error ? error.name : 'unknown'}`))
        }),
      )
    },
  }
}

export type Identity = ReturnType<typeof createIdentity>

/**
 * An account that an admin has closed is nobody's.
 * Every request starts with this, so it is one query, and whoever has no child's view open pays nothing for it. Once a
 * child's profile has gone, the phone in their hand is signed out. It never falls back to the adult.
 */
async function readCaller(db: DatabasePort, loginId: string, sessionToken: string): Promise<Caller> {
  const found = await db.query<{ personId: PersonId; inView: string | null; childId: ChildId | null; isOver: boolean }>(
    `select person.id as "personId", child_view.session_hash as "inView", child_view.child_id as "childId",
            ${VIEW_IS_OVER} as "isOver"
       from person left join child_view on child_view.guardian_id = person.id
      where person.login_id = $1 and person.shut_at is null`,
    [loginId],
  )
  const [{ personId, inView } = {}] = found
  if (personId === undefined) return { kind: 'stranger' }
  if (inView === null) return { kind: 'member', personId }

  const session = await hashToken(sessionToken)
  const view = found.find((one) => one.inView === session)
  if (!view) return { kind: 'member', personId }
  const { childId, isOver } = view
  return childId === null ? { kind: 'stranger' } : { kind: 'child', childId, guardianId: personId, isOver }
}

async function findPerson(db: DatabasePort, loginId: string): Promise<{ person: Person; changed: number } | null> {
  const [found] = await db.query<Person & { changed: number }>(
    `select ${PERSON}, ways_in_changed as changed from person where login_id = $1 and shut_at is null`,
    [loginId],
  )
  if (!found) return null
  const { changed, ...person } = found
  return { person, changed }
}
