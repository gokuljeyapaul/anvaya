import type { Passkey, PersonId } from '@anvaya/shared'
import type { DatabasePort, PublicPasskey } from '../../integrations/ports'
import { isoTime } from '../time'

/** Someone with a login, as they were when a change began. */
export interface Myself {
  id: PersonId
  loginId: string
  name: string
  /** When their ways in last changed, as `access/way-in-changes` counts. */
  changed: number
}

export async function findMyself(db: DatabasePort, which: 'id' | 'login_id', value: string): Promise<Myself | null> {
  const [me] = await db.query<Myself>(
    `select id, login_id as "loginId", name, ways_in_changed as changed from person
      where ${which} = $1 and login_id is not null`,
    [value],
  )
  return me ?? null
}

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
 * One change at a time, and nobody closes their account meanwhile. False when they have already, or when a way in was
 * replaced or removed since this change began: then whoever began it may be the one it was meant to keep out.
 */
export async function holdMyself(tx: DatabasePort, { id, loginId, changed }: Myself): Promise<boolean> {
  const rows = await tx.query(
    'select 1 from person where id = $1 and login_id = $2 and ways_in_changed = $3 for no key update',
    [id, loginId, changed],
  )
  return rows.length > 0
}
