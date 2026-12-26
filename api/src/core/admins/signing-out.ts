import type { PersonId } from '@anvaya/shared'
import type { KnownPhones } from '../../access/known-phones'
import type { DatabasePort, SignInPort } from '../../integrations/ports'

export interface SigningOutNeeds {
  db: DatabasePort
  /** One that ends being an admin too. */
  signIn: Pick<SignInPort, 'endSessions' | 'endPasswordResets'>
  phones: Pick<KnownPhones, 'forgetOthers'>
}

/**
 * Every phone, and every link for a new password that is on its way. Their ways in stay, or their owner couldn't come
 * back. Fails when whoever keeps the sessions can't be reached.
 */
export async function signOutEverywhere({ db, signIn, phones }: SigningOutNeeds, personId: PersonId): Promise<void> {
  const [login] = await db.query<{ id: string | null }>('select login_id as id from person where id = $1', [personId])
  if (!login?.id) return
  await signIn.endPasswordResets(login.id)
  await signIn.endSessions(login.id)
  await phones.forgetOthers(personId, null)
}
