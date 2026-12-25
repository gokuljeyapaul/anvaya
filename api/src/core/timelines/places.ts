import { createSecretToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'
import type { Place } from './entries'

const HMAC = { name: 'HMAC', hash: 'SHA-256' }
const SEAL_BYTES = 32

/**
 * Writes down where a page ended, so the next can go on from there. Sealed, so nobody can change it or use it for
 * another person, timeline or order.
 */
export function createPlaces(db: DatabasePort) {
  let known: Promise<CryptoKey> | null = null

  /** Kept in the database, so pages still go on after a new release or on another copy of the backend. */
  function key(): Promise<CryptoKey> {
    known ??= loadKey(db).catch((error: unknown) => {
      known = null
      throw error
    })
    return known
  }

  return {
    async write(timeline: string[], place: Place): Promise<string> {
      const written = new TextEncoder().encode(JSON.stringify(place))
      const seal = await crypto.subtle.sign(HMAC, await key(), sealed(timeline, written))
      return toText(new Uint8Array([...new Uint8Array(seal), ...written]))
    },

    /** Null when we never wrote it, or not for this timeline. */
    async read(timeline: string[], text: string): Promise<Place | null> {
      const bytes = fromText(text)
      if (!bytes || bytes.length <= SEAL_BYTES) return null
      const [seal, written] = [bytes.slice(0, SEAL_BYTES), bytes.slice(SEAL_BYTES)]
      if (!(await crypto.subtle.verify(HMAC, await key(), seal, sealed(timeline, written)))) return null
      return JSON.parse(new TextDecoder().decode(written)) as Place
    },
  }
}

const sealed = (timeline: string[], written: Uint8Array) =>
  new TextEncoder().encode(JSON.stringify([...timeline, new TextDecoder().decode(written)]))

async function loadKey(db: DatabasePort): Promise<CryptoKey> {
  const { token } = await createSecretToken()
  // Two copies of the backend may both be first. Then one of them wins, and both use that one.
  await db.query('insert into timeline_key (secret) values ($1) on conflict do nothing', [token])
  const [row] = await db.query<{ secret: string }>('select secret from timeline_key')
  if (!row) throw new Error('There is no key for the pages of a timeline')
  return crypto.subtle.importKey('raw', new TextEncoder().encode(row.secret), HMAC, false, ['sign', 'verify'])
}

function toText(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function fromText(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[\w-]+$/.test(text)) return null
  try {
    return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0))
  } catch {
    return null
  }
}
