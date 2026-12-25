import { WEB_ORIGIN } from './api'

const { subtle } = globalThis.crypto

type Bytes = Uint8Array<ArrayBuffer>

/** What the server asks a phone for, as far as this phone reads it. The rest is checked where it matters. */
export interface CreateOptions {
  challenge: string
  rp: { id?: string; name: string }
  user: { id: string; name: string; displayName: string }
  pubKeyCredParams: { type: string; alg: number }[]
  excludeCredentials?: { id: string }[]
  authenticatorSelection?: { residentKey?: string; requireResidentKey?: boolean; userVerification?: string }
  attestation?: string
}
export interface GetOptions {
  challenge: string
  rpId?: string
  allowCredentials?: { id: string }[]
  userVerification?: string
}

/** What a phone sends back. The same JSON that every browser and phone app makes. */
export interface PasskeyAnswer {
  id: string
  rawId: string
  type: 'public-key'
  clientExtensionResults: object
  response: Record<string, string | string[] | undefined>
}

/** What a dishonest or broken phone would do differently. */
export interface Trick {
  /** The page that asked. */
  origin?: string
  /** The site the passkey says it is for. */
  siteId?: string
  challenge?: string
  /** `webauthn.create` or `webauthn.get`. */
  type?: string
  /** False when nobody gave their finger, face or code. */
  verified?: boolean
  /** Inside a frame on somebody else's page. */
  crossOrigin?: boolean
  /** Always 0 for passkeys that are kept on several devices. */
  counter?: number
  /** Changes one part after it was signed. */
  change?: 'signature' | 'authenticatorData' | 'clientDataJSON'
  /** Signs with another passkey's key. */
  signWith?: CryptoKey
}

interface Kept {
  id: string
  siteId: string
  userId: string
  key: CryptoKey
}

export interface Phone {
  create: (options: CreateOptions, trick?: Trick) => Promise<PasskeyAnswer>
  /** With the newest passkey for that site, or one it is told to use. */
  get: (options: GetOptions, trick?: Trick & { with?: string }) => Promise<PasskeyAnswer>
  kept: Kept[]
}

export const SITE_ID = new URL(WEB_ORIGIN).hostname
const ES256 = -7
const [PRESENT, VERIFIED, CAN_SYNC, IS_SYNCED, HAS_KEY] = [0x01, 0x04, 0x08, 0x10, 0x40]

/** A phone that keeps passkeys and really signs with them, as a synced one does. */
export function newPhone(): Phone {
  const kept: Kept[] = []
  return {
    kept,
    async create({ challenge, rp, user, pubKeyCredParams }, trick = {}) {
      if (!pubKeyCredParams.some(({ alg }) => alg === ES256)) throw new Error('This phone only knows ES256')
      const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
      const rawId = crypto.getRandomValues(new Uint8Array(32))
      const siteId = trick.siteId ?? rp.id ?? SITE_ID
      const id = base64url(rawId)
      const authData = join(await whereAndHow(siteId, HAS_KEY, trick), keyPart(rawId, await publicKeyOf(pair)))
      const clientDataJSON = clientData('webauthn.create', challenge, trick)
      kept.push({ id, siteId, userId: user.id, key: pair.privateKey })
      return answer(id, {
        clientDataJSON: base64url(clientDataJSON),
        attestationObject: base64url(withoutAttestation(authData)),
        transports: ['internal', 'hybrid'],
      })
    },
    async get({ challenge, rpId = SITE_ID }, trick = {}) {
      const found = kept.findLast(({ id, siteId }) => (trick.with === undefined ? siteId === rpId : id === trick.with))
      if (!found) throw new Error('This phone has no passkey for that site')
      const authData = await whereAndHow(trick.siteId ?? rpId, 0, trick)
      const clientDataJSON = clientData('webauthn.get', challenge, trick)
      const signature = await sign(trick.signWith ?? found.key, authData, clientDataJSON)
      const parts = { authenticatorData: authData, clientDataJSON, signature }
      if (trick.change) parts[trick.change] = changed(trick.change, parts[trick.change])
      return answer(found.id, {
        clientDataJSON: base64url(parts.clientDataJSON),
        authenticatorData: base64url(parts.authenticatorData),
        signature: base64url(parts.signature),
        userHandle: found.userId,
      })
    },
  }
}

/** The first passkey on a phone that has one. */
export function firstOn({ kept: [first] }: Phone): Kept {
  if (!first) throw new Error('This phone has no passkey')
  return first
}

const answer = (id: string, response: PasskeyAnswer['response']): PasskeyAnswer => ({
  id,
  rawId: id,
  type: 'public-key',
  clientExtensionResults: {},
  response,
})

export function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url')
}

function join(...parts: Uint8Array[]): Bytes {
  return Uint8Array.from(parts.flatMap((part) => [...part]))
}

function clientData(type: string, challenge: string, trick: Trick): Bytes {
  const { origin = WEB_ORIGIN, crossOrigin = false } = trick
  const said = { type: trick.type ?? type, challenge: trick.challenge ?? challenge, origin, crossOrigin }
  return new TextEncoder().encode(JSON.stringify(said))
}

/** The site, who was there, and how often this passkey was used. */
async function whereAndHow(siteId: string, more: number, { verified = true, counter = 0 }: Trick): Promise<Bytes> {
  const site = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(siteId)))
  const flags = PRESENT | (verified ? VERIFIED : 0) | CAN_SYNC | IS_SYNCED | more
  const count = new Uint8Array(4)
  new DataView(count.buffer).setUint32(0, counter)
  return join(site, Uint8Array.of(flags), count)
}

async function publicKeyOf({ publicKey }: CryptoKeyPair): Promise<Bytes> {
  const { x = '', y = '' } = await subtle.exportKey('jwk', publicKey)
  // A map of five: an elliptic key, for ES256, on P-256, and the point itself.
  const beforeX = Uint8Array.of(0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20)
  const beforeY = Uint8Array.of(0x22, 0x58, 0x20)
  return join(beforeX, Buffer.from(x, 'base64url'), beforeY, Buffer.from(y, 'base64url'))
}

function keyPart(id: Bytes, publicKey: Bytes): Bytes {
  const nobodysModel = new Uint8Array(16)
  return join(nobodysModel, Uint8Array.of(0, id.length), id, publicKey)
}

/** {"fmt": "none", "attStmt": {}, "authData": …} in CBOR. */
function withoutAttestation(authData: Bytes): Bytes {
  const text = (word: string) => join(Uint8Array.of(0x60 + word.length), new TextEncoder().encode(word))
  return join(
    Uint8Array.of(0xa3),
    text('fmt'),
    text('none'),
    text('attStmt'),
    Uint8Array.of(0xa0),
    text('authData'),
    Uint8Array.of(0x58, authData.length),
    authData,
  )
}

async function sign(key: CryptoKey, authData: Bytes, clientDataJSON: Bytes): Promise<Bytes> {
  const said = new Uint8Array(await subtle.digest('SHA-256', clientDataJSON))
  const plain = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, join(authData, said))
  return asDer(new Uint8Array(plain))
}

/** Phones write the two halves of a signature as ASN.1 numbers. Web Crypto only puts them side by side. */
function asDer(plain: Bytes): Bytes {
  const number = (half: Bytes) => {
    const start = half.findIndex((byte) => byte !== 0)
    const short = half.subarray(start)
    const positive = (short[0] ?? 0) > 127 ? join(Uint8Array.of(0), short) : short
    return join(Uint8Array.of(0x02, positive.length), positive)
  }
  const both = join(number(plain.subarray(0, 32)), number(plain.subarray(32)))
  return join(Uint8Array.of(0x30, both.length), both)
}

/** Still readable, but no longer what was signed. */
function changed(what: NonNullable<Trick['change']>, bytes: Bytes): Bytes {
  if (what === 'clientDataJSON') {
    return new TextEncoder().encode(new TextDecoder().decode(bytes).replace('{', '{"extra":1,'))
  }
  const other = Uint8Array.from(bytes)
  const last = other.length - 1
  other[last] = (other[last] ?? 0) ^ 1
  return other
}
