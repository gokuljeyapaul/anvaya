import { createHash, createHmac } from 'node:crypto'

const HEADER = 'AWS4-HMAC-SHA256'
export const UNSIGNED = 'UNSIGNED-PAYLOAD'
const MINUTES_15 = 15 * 60_000

export interface Asked {
  method: string
  url: URL
  headers: Headers
}
interface Signed {
  credential: string
  signedHeaders: string
  signature: string
  /** Like 20130524T000000Z. */
  at: string
  payload: string
}

export const sha256 = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest()
const encode = (text: string) =>
  encodeURIComponent(text).replaceAll(/[!'()*]/g, (one) => `%${one.charCodeAt(0).toString(16).toUpperCase()}`)
/** As AWS describes it, and checked in a test against the examples AWS publishes. */
export function signatureFor(
  { method, url, headers }: Asked,
  signed: Omit<Signed, 'signature'>,
  secret: string,
): string {
  const [, day = '', region = '', service = '', end = ''] = signed.credential.split('/')
  const query = [...url.searchParams]
    .filter(([name]) => name !== 'X-Amz-Signature')
    .map(([name, value]) => `${encode(name)}=${encode(value)}`)
    .toSorted((one, other) => (one < other ? -1 : 1))
    .join('&')
  const names = signed.signedHeaders.split(';')
  const lines = names.map((name) => `${name}:${(headers.get(name) ?? '').trim().replaceAll(/\s+/g, ' ')}\n`).join('')
  const request = [method, url.pathname, query, lines, signed.signedHeaders, signed.payload].join('\n')
  const scope = `${day}/${region}/${service}/${end}`
  const key = [region, service, end].reduce(hmac, hmac(`AWS4${secret}`, day))
  return hmac(key, [HEADER, signed.at, scope, sha256(request)].join('\n')).toString('hex')
}

/** What is wrong with how a request is signed, as S3 would name it. Null when it is fine. */
export function wrongWith(asked: Asked, body: Uint8Array, keys: { id: string; secret: string }): string | null {
  const signed = inHeader(asked) ?? inAddress(asked.url)
  if (!signed) return 'AccessDenied'
  if (!signed.credential.startsWith(`${keys.id}/`)) return 'InvalidAccessKeyId'
  if (signed.credential !== `${keys.id}/${signed.at.slice(0, 8)}/auto/s3/aws4_request`) return 'InvalidRequest'
  if (!signsEnough(asked.headers, signed.signedHeaders)) return 'AccessDenied'
  if (signatureFor(asked, signed, keys.secret) !== signed.signature) return 'SignatureDoesNotMatch'
  if (signed.payload !== UNSIGNED && signed.payload !== sha256(body)) return 'XAmzContentSHA256Mismatch'
  return wrongTime(asked.url, signed.at)
}

function signsEnough(headers: Headers, signedHeaders: string): boolean {
  const names = signedHeaders.split(';')
  const needed = [...headers.keys()].filter((name) => name.startsWith('x-amz-') || name === 'content-type')
  return names.join(';') === names.toSorted().join(';') && ['host', ...needed].every((name) => names.includes(name))
}

function wrongTime(url: URL, at: string): string | null {
  const signedAt = Date.parse(at.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))
  if (!(Math.abs(Date.now() - signedAt) >= 0)) return 'AuthorizationHeaderMalformed'
  const expires = url.searchParams.get('X-Amz-Expires')
  if (expires === null) return Math.abs(Date.now() - signedAt) > MINUTES_15 ? 'RequestTimeTooSkewed' : null
  if (!/^\d+$/.test(expires) || Number(expires) < 1 || Number(expires) > 604_800)
    return 'AuthorizationQueryParametersError'
  return Date.now() > signedAt + Number(expires) * 1000 ? 'ExpiredRequest' : null
}

function inHeader({ headers }: Asked): Signed | null {
  const found = /^AWS4-HMAC-SHA256 Credential=(\S+?), ?SignedHeaders=(\S+?), ?Signature=([\da-f]{64})$/.exec(
    headers.get('authorization') ?? '',
  )
  const [, credential, signedHeaders, signature] = found ?? []
  const [at, payload] = [headers.get('x-amz-date'), headers.get('x-amz-content-sha256')]
  if (!credential || !signedHeaders || !signature || at === null || payload === null) return null
  return { credential, signedHeaders, signature, at, payload }
}

function inAddress({ searchParams }: URL): Signed | null {
  const [credential, signedHeaders, signature, at] = ['Credential', 'SignedHeaders', 'Signature', 'Date'].map((name) =>
    searchParams.get(`X-Amz-${name}`),
  )
  if (!credential || !signedHeaders || !signature || !at || searchParams.get('X-Amz-Algorithm') !== HEADER) return null
  return { credential, signedHeaders, signature, at, payload: UNSIGNED }
}
