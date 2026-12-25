import type { Input, Language, Person, PersonId } from '@anvaya/shared'
import type { Caller } from '../access/can'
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
}

const PERSON = 'id, name, language, login_id is not null as joined'

/** Works out who is calling, and opens sessions. A null session means the details were not accepted. */
export function createIdentity({ signIn, db, report, background, sendsEmail }: IdentityNeeds) {
  async function enter({ loginId, sessionToken }: SignedIn): Promise<Session | null> {
    const person = await findPerson(db, loginId)
    if (person) return { person, token: sessionToken }
    // They have just closed their account, or their login was never made here. Neither opens anything.
    await signIn.endSession(sessionToken)
    return null
  }

  return {
    sendsEmail,

    async identify(sessionToken: string | null): Promise<Caller> {
      const login = sessionToken === null ? null : await signIn.loginFor(sessionToken)
      const person = login && (await findPerson(db, login.loginId))
      return person ? { kind: 'member', personId: person.id } : { kind: 'stranger' }
    },

    async signUp({ name, language, email, password }: Input<'signUp'>): Promise<Session | null> {
      const login = await signIn.signUp({ email, password })
      if (!login) return null
      try {
        return { person: await addPerson(db, login.loginId, name, language), token: login.sessionToken }
      } catch (error) {
        // A login without a person could never sign in, or sign up again.
        await signIn.removeLogin(login.loginId).catch(report)
        throw error
      }
    },

    async signIn(details: Input<'signIn'>): Promise<Session | null> {
      const login = await signIn.signIn(details)
      return login && enter(login)
    },

    /** For somebody who has shown who they are without us. Null when nobody uses this login any more. */
    async enterAs(loginId: string): Promise<Session | null> {
      return enter(await signIn.openSession(loginId))
    },

    me: (personId: PersonId) => readPerson(db, personId),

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

    finishPasswordReset: (details: Input<'finishPasswordReset'>) => signIn.finishPasswordReset(details),
  }
}

export type Identity = ReturnType<typeof createIdentity>

async function findPerson(db: DatabasePort, loginId: string): Promise<Person | null> {
  const [person] = await db.query<Person>(`select ${PERSON} from person where login_id = $1`, [loginId])
  return person ?? null
}

async function readPerson(db: DatabasePort, personId: PersonId): Promise<Person> {
  const [person] = await db.query<Person>(`select ${PERSON} from person where id = $1`, [personId])
  if (!person) throw new Error('A signed-in person disappeared')
  return person
}

async function addPerson(db: DatabasePort, loginId: string, name: string, language: Language): Promise<Person> {
  const [person] = await db.query<Person>(
    `insert into person (login_id, name, language) values ($1, $2, $3) returning ${PERSON}`,
    [loginId, name, language],
  )
  if (!person) throw new Error('A person disappeared while being created')
  return person
}
