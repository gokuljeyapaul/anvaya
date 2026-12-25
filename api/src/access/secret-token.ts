const TOKEN_BYTES = 32

/** Give this to one person, once. Never store or log it. */
export function newSecretToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)))
}

/** Store this, and never the token. It can check one but never recreate it. */
export async function hashToken(token: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytesOf(token))))
}

/** For a link that we send. After a new secret, none that was sent before is found any more. */
export const hashOfLink = (secret: string, token: string) => signedWith(secret, `link/${token}`)

/** Always the same for the same text, and nobody without the secret can make it or work back from it. */
export async function signedWith(secret: string, text: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', await keyFrom(secret), bytesOf(text))))
}

/** How long it takes says nothing about how much of it was right. */
export async function isSignedWith(secret: string, text: string, signature: string): Promise<boolean> {
  const signed = Uint8Array.from(signature.match(/../g) ?? [], (byte) => parseInt(byte, 16))
  return crypto.subtle.verify('HMAC', await keyFrom(secret), signed, bytesOf(text))
}

const bytesOf = (text: string) => new TextEncoder().encode(text)
const keyFrom = (secret: string) =>
  crypto.subtle.importKey('raw', bytesOf(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
