import type { Input, Language, Person, PersonId } from '@anvaya/shared'
import type { Caller } from '../access/can'
import { NotReady } from '../integrations/ports'
import type { DatabasePort, SignInPort } from '../integrations/ports'

export interface Session {
  person: Person
  token: string
}

export interface IdentityNeeds {
  signIn: SignInPort
  db: DatabasePort
  report: (error: unknown) => void
  background: (work: Promise<void>) => void
  /** Whether the account behind a login has closed, and the login itself is still to go. */
  isClosing: (loginId: string) => Promise<boolean>
  sendsEmail: boolean
}

/** Google doesn't say which language someone reads, so they start here and can change it. */
const FIRST_LANGUAGE: Language = 'en-IN'

const PERSON = 'id, name, language, login_id is not null as joined'

/** Works out who is calling, and opens sessions. A null session means the details were not accepted. */
export function createIdentity({ signIn, db, report, background, isClosing, sendsEmail }: IdentityNeeds) {
  return {
    async identify(sessionToken: string | null): Promise<Caller> {
      const login = sessionToken === null ? null : await signIn.loginFor(sessionToken)
      const person = login && (await findPerson(db, login.loginId))
      return person ? { kind: 'member', personId: person.id } : { kind: 'stranger' }
    },

    async signUp({ name, language, email, password }: Input<'signUp'>): Promise<Session | null> {
      const login = await signIn.signUp({ email, password })
      if (!login) return null
      try {
        return { person: await ensurePerson(db, login.loginId, name, language), token: login.sessionToken }
      } catch (error) {
        // A login without a person could never sign in, or sign up again.
        await signIn.removeLogin(login.loginId).catch(report)
        throw error
      }
    },

    async signIn(details: Input<'signIn'>): Promise<Session | null> {
      const login = await signIn.signIn(details)
      if (!login) return null
      const person = await findPerson(db, login.loginId)
      if (person) return { person, token: login.sessionToken }
      // They have just closed their account, and the login itself is still going.
      await signIn.endSession(login.sessionToken)
      return null
    },

    me: (personId: PersonId) => readPerson(db, personId),

    /** Their email, once they have shown that it is really them. Null when it isn't. */
    async prove(personId: PersonId, proof: Input<'closeAccount'>): Promise<{ email: string } | null> {
      const [person] = await db.query<{ loginId: string | null }>(
        'select login_id as "loginId" from person where id = $1',
        [personId],
      )
      return person?.loginId ? signIn.prove(person.loginId, proof) : null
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
      if (!sendsEmail) throw new NotReady()
      background(
        signIn.sendPasswordReset(email).catch((error: unknown) => {
          // The original error may name the address.
          report(new Error(`A password reset was not sent: ${error instanceof Error ? error.name : 'unknown'}`))
        }),
      )
    },

    finishPasswordReset: (details: Input<'finishPasswordReset'>) => signIn.finishPasswordReset(details),

    startGoogle: () => signIn.startGoogle(),

    async finishGoogle(details: Input<'finishGoogle'>): Promise<Session | null> {
      const login = await signIn.finishGoogle(details)
      if (!login) return null
      if (await isClosing(login.loginId)) {
        await signIn.endSession(login.sessionToken)
        return null
      }
      return {
        person: await ensurePerson(db, login.loginId, login.name, FIRST_LANGUAGE),
        token: login.sessionToken,
      }
    },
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

/** Safe to repeat: the second sign-in with Google finds the person the first one made. */
async function ensurePerson(db: DatabasePort, loginId: string, name: string, language: Language): Promise<Person> {
  await db.query(
    'insert into person (login_id, name, language) values ($1, $2, $3) on conflict (login_id) do nothing',
    [loginId, name, language],
  )
  const person = await findPerson(db, loginId)
  if (!person) throw new Error('A person disappeared while being created')
  return person
}
