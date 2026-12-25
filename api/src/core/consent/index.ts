import type { Input, PersonId } from '@anvaya/shared'
import type { DatabasePort, VoiceConsent } from '../../integrations/ports'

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

/** Every proof ever made, so a copy or a look-alike can be told from a real one. Forgotten with the proof itself. */
const proofs = new WeakSet()

/**
 * Proof that somebody lent their voice, or null. Ask for a new one each time, because they may say no at any moment.
 * Never for someone without a sign-in, such as a child: they can't have said it themselves.
 */
export async function voiceConsent(db: DatabasePort, personId: PersonId): Promise<VoiceConsent | null> {
  const yes = await db.query(
    `select 1 from consent join person on person.id = consent.person_id
      where person.id = $1 and person.login_id is not null
        and consent.kind = 'voice_cloning' and consent.granted`,
    [personId],
  )
  if (yes.length === 0) return null
  const proof = Object.freeze({}) as VoiceConsent
  proofs.add(proof)
  return proof
}

export function isVoiceConsent(proof: unknown): boolean {
  return typeof proof === 'object' && proof !== null && proofs.has(proof)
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
