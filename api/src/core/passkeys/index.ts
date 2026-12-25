import type { PersonId } from '@anvaya/shared'
import type { DatabasePort, PasskeyPort } from '../../integrations/ports'
import { createAccounts } from './accounts'
import type { AccountsNeeds } from './accounts'
import { createChallenges } from './challenges'
import { createPasswords } from './passwords'
import type { PasswordsNeeds } from './passwords'
import { createProve } from './proving'
import type { ProvingNeeds } from './proving'
import { createWaysIn } from './ways-in'
import type { WaysInNeeds } from './ways-in'

export type { EnteredWithCode } from './accounts'
export type { ThisPhone } from './passwords'

export interface PasskeysNeeds extends Omit<AccountsNeeds, 'signIn' | 'guessing' | 'phones'>, WaysInNeeds {
  guessing: AccountsNeeds['guessing'] & ProvingNeeds['guessing'] & PasswordsNeeds['guessing']
  phones: AccountsNeeds['phones'] & PasswordsNeeds['phones']
  passkeys: PasskeyPort
  linkSecret: string
  now: () => Date
}

/** Getting in without typing a password, and changing how one gets in. Owns: passkey, passkey_challenge, recovery_code. */
export function createPasskeys(needs: PasskeysNeeds) {
  const challenges = createChallenges(needs)
  const prove = createProve(needs, challenges)
  const passwords = createPasswords(needs, prove)
  return {
    ...createAccounts(needs, challenges),
    finishPasswordReset: (...given: Parameters<typeof passwords.finishReset>) => passwords.finishReset(...given),
    waysIn: createWaysIn(needs, challenges, prove, passwords),
  }
}

export type Passkeys = ReturnType<typeof createPasskeys>

/** When they close their account. They may stay as somebody without a name, so this doesn't go by itself. */
export async function forgetPasskeysOf(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from passkey where person_id = $1', [personId])
  await tx.query('delete from recovery_code where person_id = $1', [personId])
  await tx.query('delete from known_phone where person_id = $1', [personId])
}
