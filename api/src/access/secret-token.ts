const TOKEN_BYTES = 32

export interface SecretToken {
  /** Give this to one person, once. Never store or log it. */
  token: string
  /** Store this. It can check a token but never recreate one. */
  hash: string
}

export async function createSecretToken(): Promise<SecretToken> {
  const token = toHex(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)))
  return { token, hash: await hashToken(token) }
}

export async function hashToken(token: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
}

/** Always the same for the same text, and nobody without the secret can make it or work back from it. */
export async function signedWith(secret: string, text: string): Promise<string> {
  const written = new TextEncoder()
  const how = { name: 'HMAC', hash: 'SHA-256' }
  const key = await crypto.subtle.importKey('raw', written.encode(secret), how, false, ['sign'])
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, written.encode(text))))
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
