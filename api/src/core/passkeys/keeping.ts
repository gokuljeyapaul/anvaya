import type { Passkey, PersonId } from '@anvaya/shared'
import type { DatabasePort, PublicPasskey } from '../../integrations/ports'
import { isoTime } from '../time'

export async function savePasskey(
  tx: DatabasePort,
  { personId, passkey, name }: { personId: PersonId; passkey: PublicPasskey; name: string },
): Promise<Passkey> {
  const [saved] = await tx.query<Passkey>(
    `insert into passkey (person_id, credential_id, public_key, name) values ($1, $2, $3, $4)
     returning id, name, ${isoTime('added_at')} as "addedAt"`,
    [personId, passkey.credentialId, passkey.publicKey, name],
  )
  if (!saved) throw new Error('An insert returned no passkey')
  return saved
}

/**
 * Keeps somebody from closing their account while a way in is added to it. False when they have already, or when the
 * login is no longer theirs.
 */
export async function holdPerson(tx: DatabasePort, personId: PersonId, loginId: string): Promise<boolean> {
  const rows = await tx.query('select 1 from person where id = $1 and login_id = $2 for key share', [personId, loginId])
  return rows.length > 0
}
