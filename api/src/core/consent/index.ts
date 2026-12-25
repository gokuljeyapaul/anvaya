import type { Consent, PersonId } from '@anvaya/shared'
import type { DatabasePort, VoiceConsent } from '../../integrations/ports'
import { isoTime } from '../time'

type Choice = Pick<Consent, 'kind' | 'granted'>
export interface WhatAiMade {
  /** After a no. */
  forget: () => Promise<void>
  /** After a yes that comes later. */
  makeAgain: () => Promise<void>
}

/**
 * What each person agreed to. The latest answer is the one that counts. Part of a transaction, because a no to AI also
 * forgets what it made of their letters and stories, and a yes that comes later makes that again. Owns: consent.
 */
export async function setConsent(
  tx: DatabasePort,
  personId: PersonId,
  { kind, granted }: Choice,
  whatAiMade?: WhatAiMade,
): Promise<void> {
  const [before] = await tx.query<{ granted: boolean }>(
    'select granted from consent where person_id = $1 and kind = $2 for update',
    [personId, kind],
  )
  await tx.query(
    `insert into consent (person_id, kind, granted) values ($1, $2, $3)
     on conflict (person_id, kind) do update set granted = excluded.granted, changed_at = now()`,
    [personId, kind, granted],
  )
  if (!granted) await whatAiMade?.forget()
  else if (before?.granted === false) await whatAiMade?.makeAgain()
}

/** Everything they have answered. */
export function readConsents(db: DatabasePort, personId: PersonId): Promise<Consent[]> {
  return db.query<Consent>(
    `select kind, granted, ${isoTime('changed_at')} as "changedAt" from consent where person_id = $1 order by kind`,
    [personId],
  )
}

/** Whether they allow AI. Until the transaction ends, they can't change their mind. */
export async function holdAiConsent(tx: DatabasePort, personId: PersonId): Promise<boolean> {
  const yes = await tx.query(
    `select 1 from consent where person_id = $1 and kind = 'ai_processing' and granted for share`,
    [personId],
  )
  return yes.length > 0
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

/** What the account itself already answered wins. A voice is only ever lent by the account itself. */
export async function handOverConsent(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query(
    `insert into consent (person_id, kind, granted, changed_at)
     select $2, kind, granted, changed_at from consent where person_id = $1 and kind <> 'voice_cloning'
     on conflict (person_id, kind) do nothing`,
    [from, to],
  )
}

/** For an account that closes. */
export async function forgetConsentOf(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from consent where person_id = $1', [personId])
}
