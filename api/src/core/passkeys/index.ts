import type { PersonId } from '@anvaya/shared'
import type { DatabasePort, PasskeyPort } from '../../integrations/ports'
import { createAccounts } from './accounts'
import type { AccountsNeeds } from './accounts'
import { createChallenges } from './challenges'
import { createWaysIn } from './ways-in'
import type { WaysInNeeds } from './ways-in'

export type { EnteredWithCode } from './accounts'

export interface PasskeysNeeds extends Omit<AccountsNeeds, 'signIn' | 'guessing'>, WaysInNeeds {
  guessing: AccountsNeeds['guessing'] & WaysInNeeds['guessing']
  passkeys: PasskeyPort
}

/** Getting in without typing a password, and changing how one gets in. Owns: passkey, passkey_challenge, recovery_code. */
export function createPasskeys(needs: PasskeysNeeds) {
  const challenges = createChallenges(needs.db, needs.passkeys)
  return { ...createAccounts(needs, challenges), waysIn: createWaysIn(needs, challenges) }
}

export type Passkeys = ReturnType<typeof createPasskeys>

/** When they close their account. They may stay as somebody without a name, so this doesn't go by itself. */
export async function forgetPasskeysOf(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from passkey where person_id = $1', [personId])
  await tx.query('delete from recovery_code where person_id = $1', [personId])
}
