import { createHash, createHmac } from 'node:crypto'

/** Signs requests the way AWS describes it as "Signature Version 4", which R2 understands too. */

const METHOD = 'AWS4-HMAC-SHA256'
const SERVICE = ['auto', 's3', 'aws4_request']
/** Https already keeps the content whole, and working this out for a video would take a Worker too long. */
const CONTENT_NOT_SIGNED = 'UNSIGNED-PAYLOAD'

export interface Keys {
  accessKeyId: string
  secretAccessKey: string
}
interface Asked {
  method: string
  /** Without the part after the `?`. */
  address: string
  query: Record<string, string>
  /** Named in small letters. All of them are signed, so none can be changed or left out. */
  headers: Record<string, string>
}

/** The address and headers to send. */
export function sign(keys: Keys, asked: Asked, now = new Date()): { url: string; headers: Record<string, string> } {
  const at = timeOf(now)
  const headers = { ...asked.headers, 'x-amz-content-sha256': CONTENT_NOT_SIGNED, 'x-amz-date': at }
  const query = queryOf(asked.query)
  const { names, signature } = signatureOf(keys, { ...asked, headers }, query, at)
  const credential = `Credential=${keys.accessKeyId}/${scopeOf(at)}`
  return {
    url: withQuery(asked.address, query),
    headers: {
      ...headers,
      authorization: `${METHOD} ${credential}, SignedHeaders=${names}, Signature=${signature}`,
    },
  }
}

/** An address that works by itself, until its time is over. */
export function signLink(keys: Keys, asked: Asked, seconds: number, now = new Date()): string {
  const at = timeOf(now)
  const query = queryOf({
    ...asked.query,
    'X-Amz-Algorithm': METHOD,
    'X-Amz-Credential': `${keys.accessKeyId}/${scopeOf(at)}`,
    'X-Amz-Date': at,
    'X-Amz-Expires': String(seconds),
    'X-Amz-SignedHeaders': namesOf(asked),
  })
  const { signature } = signatureOf(keys, asked, query, at)
  return `${withQuery(asked.address, query)}&X-Amz-Signature=${signature}`
}

function signatureOf(keys: Keys, asked: Asked, query: string, at: string) {
  const { host, pathname } = new URL(asked.address)
  const headers: Record<string, string> = { ...asked.headers, host }
  const names = namesOf(asked)
  const lines = names.split(';').map((name) => `${name}:${headers[name] ?? ''}\n`)
  const request = [asked.method, pathname, query, lines.join(''), names, CONTENT_NOT_SIGNED].join('\n')
  const text = [METHOD, at, scopeOf(at), createHash('sha256').update(request).digest('hex')].join('\n')
  const key = [at.slice(0, 8), ...SERVICE].reduce<string | Buffer>(hmac, `AWS4${keys.secretAccessKey}`)
  return { names, signature: hmac(key, text).toString('hex') }
}

const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest()
const namesOf = ({ headers }: Asked) => [...Object.keys(headers), 'host'].toSorted().join(';')
const scopeOf = (at: string) => [at.slice(0, 8), ...SERVICE].join('/')
/** Like 20130524T000000Z. */
const timeOf = (now: Date) => now.toISOString().replace(/\.\d+/, '').replaceAll(/[-:]/g, '')
const withQuery = (address: string, query: string) => (query === '' ? address : `${address}?${query}`)

function queryOf(query: Record<string, string>): string {
  const pairs = Object.entries(query).map(([name, value]) => `${encode(name)}=${encode(value)}`)
  return pairs.toSorted().join('&')
}

/** As strict as AWS: JavaScript leaves these five as they are. */
const encode = (text: string) =>
  encodeURIComponent(text).replaceAll(/[!'()*]/g, (one) => `%${one.charCodeAt(0).toString(16).toUpperCase()}`)
