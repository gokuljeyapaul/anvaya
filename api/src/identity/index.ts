import type { Input, Language, Person } from '@anvaya/shared'
import type { Caller } from '../access/can'
import type { DatabasePort, SignInPort } from '../integrations/ports'

export interface Session {
  person: Person
  token: string
}

/** Google doesn't say which language someone reads, so they start here and can change it. */
const FIRST_LANGUAGE: Language = 'en-IN'

/** Works out who is calling, and opens sessions. A null session means the details were not accepted. */
export function createIdentity(signIn: SignInPort, db: DatabasePort) {
  return {
    async identify(sessionToken: string | null): Promise<Caller> {
      const login = sessionToken === null ? null : await signIn.loginFor(sessionToken)
      const person = login && (await findPerson(db, login.loginId))
      return person ? { kind: 'member', personId: person.id } : { kind: 'stranger' }
    },

    async signUp({ name, language, email, password }: Input<'signUp'>): Promise<Session | null> {
      const login = await signIn.signUp({ email, password })
      return login && { person: await ensurePerson(db, login.loginId, name, language), token: login.sessionToken }
    },

    async signIn(details: Input<'signIn'>): Promise<Session | null> {
      const login = await signIn.signIn(details)
      if (!login) return null
      const person = await findPerson(db, login.loginId)
      if (!person) throw new Error('A login has no person')
      return { person, token: login.sessionToken }
    },

    startGoogle: () => signIn.startGoogle(),

    async finishGoogle(details: Input<'finishGoogle'>): Promise<Session | null> {
      const login = await signIn.finishGoogle(details)
      return (
        login && {
          person: await ensurePerson(db, login.loginId, login.name, FIRST_LANGUAGE),
          token: login.sessionToken,
        }
      )
    },
  }
}

export type Identity = ReturnType<typeof createIdentity>

async function findPerson(db: DatabasePort, loginId: string): Promise<Person | null> {
  const [person] = await db.query<Person>('select id, name, language, true as joined from person where login_id = $1', [
    loginId,
  ])
  return person ?? null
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
