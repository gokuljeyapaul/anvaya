import { Email, NewName, Password } from '@anvaya/shared'
import type { Entered, Output } from '@anvaya/shared'
import type { Result } from '../api/client'
import type { Refused } from './page'
import type { Passkeys } from './passkeys'

/** Why somebody isn't in yet. What they typed is still there. */
export type EntryTrouble =
  /** Empty, too long, or with an address of a website in it. */
  | 'name'
  | 'email'
  /** At least 10 characters. */
  | 'password_too_short'
  | 'password_too_long'
  /** There is an account with this email, and another password. Let them sign in instead. */
  | 'taken'
  /** The phone made none, or they said no when it asked. The password still works. */
  | 'no_passkey'
  /** For a new account: too many today. For an invitation it is this connection, and the invitation stays good. */
  | 'too_many_tries'
  /** They are in as many circles as one person can be. Leaving one makes room, and the invitation stays good. */
  | 'too_many_circles'
  | 'offline'
  | 'failed'

const TROUBLE: Partial<Record<Refused | 'no_passkey', EntryTrouble>> = {
  wrong_credentials: 'taken',
  password_too_long: 'password_too_long',
  too_many_tries: 'too_many_tries',
  too_many_circles: 'too_many_circles',
  offline: 'offline',
  no_passkey: 'no_passkey',
}
export const entryTrouble = (error: Refused | 'no_passkey'): EntryTrouble => TROUBLE[error] ?? 'failed'

/** The first thing that can't be right in what they typed. It is known without asking anybody. */
export function wrongIn(typed: { name?: string; email?: string; password?: string }): EntryTrouble | null {
  if (typed.name !== undefined && !NewName.safeParse(typed.name).success) return 'name'
  if (typed.email !== undefined && !Email.safeParse(typed.email.trim()).success) return 'email'
  const { password } = typed
  if (password === undefined || Password.safeParse(password).success) return null
  return password.length < 10 ? 'password_too_short' : 'password_too_long'
}

/** From what the phone has to sign, to what comes of it. */
export async function withNewPasskey(
  { create, deviceName }: Passkeys,
  start: () => Promise<Result<Output<'startPasskeyJoin'>>>,
  finish: (made: { passkeyName: string; passkey: Awaited<ReturnType<Passkeys['create']>> }) => Promise<Result<Entered>>,
): Promise<Result<Entered> | { ok: false; error: 'no_passkey' }> {
  const started = await start()
  if (!started.ok) return started
  const passkey = await create(started.data.options).catch(() => null)
  return passkey ? finish({ passkeyName: deviceName(), passkey }) : { ok: false, error: 'no_passkey' }
}
