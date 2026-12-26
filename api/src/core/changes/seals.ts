import type { PersonId } from '@anvaya/shared'

const IV_BYTES = 12
const LETTERS = /^[\w-]+$/

/**
 * Where a screen goes on from. It is sealed for one person, so what another was given is no use. And it can't be read,
 * because how fast the numbers in it grow would tell how much is going on.
 */
export function createSeals(secret: string) {
  let known: Promise<CryptoKey> | null = null
  const key = () => (known ??= keyFrom(secret))
  const how = (person: PersonId, iv: Uint8Array<ArrayBuffer>) => ({
    name: 'AES-GCM',
    iv,
    additionalData: new TextEncoder().encode(`changes/${person}`),
  })

  return {
    async write(person: PersonId, text: string): Promise<string> {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
      const sealed = await crypto.subtle.encrypt(how(person, iv), await key(), new TextEncoder().encode(text))
      const letters = btoa(String.fromCharCode(...iv, ...new Uint8Array(sealed)))
      return letters.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
    },

    /** Null when we never wrote it for this person. */
    async read(person: PersonId, sealed: string): Promise<string | null> {
      if (!LETTERS.test(sealed)) return null
      try {
        const letters = atob(sealed.replaceAll('-', '+').replaceAll('_', '/'))
        const bytes = Uint8Array.from(letters, (letter) => letter.charCodeAt(0))
        const [iv, rest] = [bytes.slice(0, IV_BYTES), bytes.slice(IV_BYTES)]
        return new TextDecoder().decode(await crypto.subtle.decrypt(how(person, iv), await key(), rest))
      } catch {
        return null
      }
    },
  }
}

/** A key of its own, so nothing sealed here says anything about what else the secret is for. */
async function keyFrom(secret: string): Promise<CryptoKey> {
  const bytes = new TextEncoder()
  const hash = 'SHA-256'
  const from = await crypto.subtle.importKey('raw', bytes.encode(secret), 'HKDF', false, ['deriveKey'])
  const how = { name: 'HKDF', hash, salt: new Uint8Array(), info: bytes.encode('changes') }
  return crypto.subtle.deriveKey(how, from, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
