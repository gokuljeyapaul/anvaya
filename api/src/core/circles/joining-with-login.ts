import type { Person } from '@anvaya/shared'
import type { Guessing, Knock } from '../../access/guessing'
import type { DatabasePort, SignedIn, SignInPort } from '../../integrations/ports'
import type { Invitations, NoEntry } from './invitations'

export interface JoinWithLoginNeeds {
  db: DatabasePort
  signIn: SignInPort
  guessing: Pick<Guessing, 'signIn'>
  /** Whether the account behind a login has closed, and the login itself is still to go. */
  isClosing: (loginId: string) => Promise<boolean>
}

export type JoinedWithLogin =
  { person: Person; token: string; email: string } | NoEntry | 'wrong_credentials' | 'too_many_tries'

interface LoginToJoinWith extends SignedIn {
  /** Made by this very join, so it is ours to undo. */
  isNew: boolean
}

/** Joining with an email and a password. */
export function createJoinWithLogin(
  { db, signIn, guessing, isClosing }: JoinWithLoginNeeds,
  joinAs: Invitations['joinAs'],
) {
  async function isUsed(loginId: string): Promise<boolean> {
    return (await db.query('select 1 from person where login_id = $1', [loginId])).length > 0
  }

  /** A new login, or one left over from a join that was interrupted. Never a login someone already uses. */
  async function findLogin(password: string, knock: Knock): Promise<LoginToJoinWith | 'too_many_tries' | null> {
    const created = await signIn.signUp({ email: knock.email, password })
    // From here on it is a way to guess a password, exactly like signing in.
    return created ? { ...created, isNew: true } : guessing.signIn(knock, () => leftOver(password, knock))
  }

  async function leftOver(password: string, { email, address }: Knock): Promise<LoginToJoinWith | null> {
    const existing = await signIn.signIn({ email, password }, address)
    if (!existing) return null
    if (!(await isUsed(existing.loginId)) && !(await isClosing(existing.loginId))) return { ...existing, isNew: false }
    await signIn.endSession(existing.sessionToken)
    return null
  }

  /**
   * The circle filled up while they were joining, or somebody else used the link first. A login left behind would stand
   * in the way next time.
   */
  async function undo({ isNew, loginId, sessionToken }: LoginToJoinWith): Promise<void> {
    // Pressing "join" twice can share one login, and the other press may have found a place.
    if (isNew && !(await isUsed(loginId))) await signIn.removeLogin(loginId)
    else await signIn.endSession(sessionToken)
  }

  return async (token: string, password: string, knock: Knock): Promise<JoinedWithLogin> => {
    const login = await findLogin(password, knock)
    if (login === null) return 'wrong_credentials'
    if (typeof login === 'string') return login
    const person = await joinAs(token, { loginId: login.loginId, alsoSave: () => Promise.resolve() })
    if (typeof person !== 'string') return { person, token: login.sessionToken, email: knock.email }
    await undo(login)
    return person
  }
}
