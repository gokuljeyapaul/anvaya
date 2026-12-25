import type { Input, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/** What each person agreed to. The latest answer is the one that counts. Owns: consent. */
export async function setConsent(
  db: DatabasePort,
  personId: PersonId,
  { kind, granted }: Input<'setConsent'>,
): Promise<void> {
  await db.query(
    `insert into consent (person_id, kind, granted) values ($1, $2, $3)
     on conflict (person_id, kind) do update set granted = excluded.granted, changed_at = now()`,
    [personId, kind, granted],
  )
}

/** What the account itself already answered wins. */
export async function handOverConsent(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query(
    `insert into consent (person_id, kind, granted, changed_at)
     select $2, kind, granted, changed_at from consent where person_id = $1
     on conflict (person_id, kind) do nothing`,
    [from, to],
  )
}

/** For an account that closes. */
export async function forgetConsentOf(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from consent where person_id = $1', [personId])
}
