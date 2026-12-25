import type { PersonId } from '@anvaya/shared'
import { hashToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'

/** Easy to write down: without the letters that look like a number, or like each other. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const LENGTH = 24
const GROUP = /.{4}(?!$)/g

/** 120 bits, in groups of four. */
function newCode(): string {
  const chosen = Array.from(crypto.getRandomValues(new Uint8Array(LENGTH)), (byte) => LETTERS[byte % LETTERS.length])
  return chosen.join('').replaceAll(GROUP, '$&-')
}

/** The same however it is typed: small letters, spaces, no dashes, or an O for a zero. */
export function fingerprintOfCode(typed: string): Promise<string> {
  const code = typed
    .toUpperCase()
    .replaceAll(/[^0-9A-Z]/g, '')
    .replaceAll('O', '0')
    .replaceAll(/[IL]/g, '1')
  return hashToken(code)
}

/** Only its fingerprint is kept, so this is the one time it can be shown. The last one stops working. */
export async function giveNewCode(tx: DatabasePort, personId: PersonId): Promise<string> {
  const code = newCode()
  await tx.query(
    `insert into recovery_code (person_id, code_hash) values ($1, $2)
     on conflict (person_id) do update set code_hash = excluded.code_hash, made_at = now()`,
    [personId, await fingerprintOfCode(code)],
  )
  return code
}
