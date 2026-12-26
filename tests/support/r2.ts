import { createHash } from 'node:crypto'
import { wrongWith } from './aws-signature'
import type { FilesPort } from '../../api/src/integrations/ports'
import { built } from './providers'
import type { StoredFile } from './storage'

/** Made up. The first looks like R2's, and nobody has it. */
export const R2 = {
  endpoint: 'https://made-up-account.r2.cloudflarestorage.com',
  accessKeyId: 'made-up-access-key',
  secretAccessKey: 'made-up-secret-access-key',
  bucket: 'anvaya',
}
export const R2_SETTINGS = {
  R2_ENDPOINT: R2.endpoint,
  R2_ACCESS_KEY_ID: R2.accessKeyId,
  R2_SECRET_ACCESS_KEY: R2.secretAccessKey,
  R2_BUCKET: R2.bucket,
}
const LEAST_PART = 5 * 1024 * 1024
type Step = 'put' | 'copy' | 'get' | 'head' | 'remove' | 'removeMany' | 'list' | 'start' | 'part' | 'finish' | 'stop'
interface Kept {
  bytes: Uint8Array
  contentType: string
  at: number
}

export interface StandInR2 {
  send: typeof fetch
  /** What a phone does with a link. It says how big the file is by itself, as every browser does. */
  phone: (method: string, url: string, headers?: Record<string, string>, body?: Uint8Array) => Promise<Response>
  kept: Map<string, Kept>
  steps: Step[]
  /** Replaces the good answer to a step, for as long as it is there. */
  answers: Map<Step, () => Response | Promise<Response>>
  /** Files sent in parts that were never finished or stopped. Storage is paid for them. */
  unfinished: () => number
  /** Clears those away, as R2 itself does after a week. */
  forgetUnfinished: () => void
  /** Every refusal, by the name S3 gives it. */
  refusals: string[]
}

/** A link can say itself how long a browser may keep the file. */
function keptBy(url: URL): Record<string, string> {
  const asked = url.searchParams.get('response-cache-control')
  return asked === null ? {} : { 'cache-control': asked }
}

export type R2Files = FilesPort & { list: (page: { after?: string; limit: number }) => Promise<StoredFile[]> }

export async function filesInR2(r2: Pick<StandInR2, 'send'>, more: Partial<typeof R2> = {}): Promise<R2Files> {
  const create = (await built('integrations/r2/index.ts', 'createR2Files')) as (needs: object) => R2Files
  return create({ ...R2, ...more, send: r2.send })
}

/** One private bucket that is as strict about signatures as the real one. */
export function createStandInR2(bucket = R2.bucket): StandInR2 {
  const kept: StandInR2['kept'] = new Map()
  const uploads = new Map<string, { key: string; contentType: string; parts: Map<number, Uint8Array> }>()
  const answers: StandInR2['answers'] = new Map()
  const [steps, refusals]: [Step[], string[]] = [[], []]

  const refuse = (status: number, code: string) => {
    refusals.push(code)
    // The real one repeats what was asked, so an error that is passed on would say too much.
    return xml(`<Error><Code>${code}</Code><Resource>${[...kept.keys()].join(' ')}</Resource></Error>`, status)
  }

  async function handle(request: Request, body: Uint8Array): Promise<Response> {
    const url = new URL(request.url)
    const headers = new Headers(request.headers)
    headers.set('host', url.host)
    const wrong = wrongWith({ method: request.method, url, headers }, body, {
      id: R2.accessKeyId,
      secret: R2.secretAccessKey,
    })
    if (wrong !== null) return refuse(403, wrong)
    const promised = headers.get('content-length')
    if (promised !== null && Number(promised) !== body.length) return refuse(400, 'IncompleteBody')
    const key = keyIn(url, bucket)
    if (key === null) return refuse(404, 'NoSuchBucket')
    const asked = stepOf(request.method, url, key)
    const step = asked === 'put' && headers.has('x-amz-copy-source') ? 'copy' : asked
    if (step === null) return refuse(501, 'NotImplemented')
    steps.push(step)
    return (await answers.get(step)?.()) ?? work[step]({ key, url, headers, body })
  }

  const save = (key: string, bytes: Uint8Array, contentType: string, headers: Headers) => {
    if (headers.get('if-none-match') === '*' && kept.has(key)) return refuse(412, 'PreconditionFailed')
    kept.set(key, { bytes, contentType, at: Date.now() })
    return null
  }

  const work: Record<Step, (asked: { key: string; url: URL; headers: Headers; body: Uint8Array }) => Response> = {
    put: ({ key, headers, body }) =>
      save(key, body, headers.get('content-type') ?? '', headers) ?? new Response(null, { headers: tag(body) }),
    copy: ({ key, headers }) => {
      const from = decodeURIComponent(headers.get('x-amz-copy-source') ?? '')
      const file = from.startsWith(`/${R2.bucket}/`) ? kept.get(from.slice(R2.bucket.length + 2)) : undefined
      if (!file) return refuse(404, 'NoSuchKey')
      kept.set(key, { ...file, at: Date.now() })
      return xml(`<CopyObjectResult><ETag>"${md5(file.bytes)}"</ETag></CopyObjectResult>`)
    },
    head: ({ key }) => {
      const file = kept.get(key)
      return new Response(
        null,
        file ? { headers: { ...about(file), 'content-length': String(file.bytes.length) } } : { status: 404 },
      )
    },
    get: ({ key, headers, url }) => {
      const file = kept.get(key)
      if (!file) return refuse(404, 'NoSuchKey')
      const range = /^bytes=(\d+)-(\d*)$/.exec(headers.get('range') ?? '')
      const said = { ...about(file), ...keptBy(url) }
      if (!range) return new Response(new Uint8Array(file.bytes), { headers: said })
      const from = Number(range[1])
      if (from >= file.bytes.length) return refuse(416, 'InvalidRange')
      const to = range[2] ? Number(range[2]) + 1 : file.bytes.length
      return new Response(new Uint8Array(file.bytes.subarray(from, to)), { status: 206, headers: said })
    },
    remove: ({ key }) => {
      kept.delete(key)
      return new Response(null, { status: 204 })
    },
    removeMany: ({ body }) => {
      const keys = [...text(body).matchAll(/<Key>([^<]*)<\/Key>/g)].map((found) => found[1] ?? '')
      if (keys.length === 0 || keys.length > 1000) return refuse(400, 'MalformedXML')
      for (const one of keys) kept.delete(one)
      return xml('<DeleteResult></DeleteResult>')
    },
    list: ({ url }) => list(url),
    start: ({ key, headers }) => {
      const id = `upload-${String(uploads.size + 1)}+/=`
      uploads.set(id, { key, contentType: headers.get('content-type') ?? '', parts: new Map() })
      return xml(`<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`)
    },
    part: ({ url, body }) => {
      const upload = uploads.get(url.searchParams.get('uploadId') ?? '')
      if (!upload) return refuse(404, 'NoSuchUpload')
      upload.parts.set(Number(url.searchParams.get('partNumber')), body)
      return new Response(null, { headers: tag(body) })
    },
    finish: ({ key, url, headers, body }) => {
      const id = url.searchParams.get('uploadId') ?? ''
      const upload = uploads.get(id)
      if (upload?.key !== key) return refuse(404, 'NoSuchUpload')
      const wanted = [...text(body).matchAll(/<Part>(.*?)<\/Part>/gs)].map((part) => ({
        number: Number(/<PartNumber>(\d+)</.exec(part[1] ?? '')?.[1]),
        etag: (/<ETag>(.*?)</.exec(part[1] ?? '')?.[1] ?? '').replaceAll(/&quot;|&#34;|"/g, ''),
      }))
      const parts = wanted.map(({ number }) => upload.parts.get(number) ?? new Uint8Array())
      const known = wanted.every(
        ({ number, etag }, i) => number === i + 1 && etag === md5(parts[i] ?? new Uint8Array()),
      )
      if (!known || parts.length !== upload.parts.size || parts.length === 0) return refuse(400, 'InvalidPart')
      const early = parts.slice(0, -1)
      if (early.some(({ length }) => length < LEAST_PART)) return refuse(400, 'EntityTooSmall')
      // R2 asks for this, and S3 doesn't.
      if (new Set(early.map(({ length }) => length)).size > 1) return refuse(400, 'InvalidPart')
      const refused = save(key, Buffer.concat(parts), upload.contentType, headers)
      if (refused) return refused
      uploads.delete(id)
      return xml('<CompleteMultipartUploadResult><ETag>"done"</ETag></CompleteMultipartUploadResult>')
    },
    stop: ({ url }) => {
      const found = uploads.delete(url.searchParams.get('uploadId') ?? '')
      return found ? new Response(null, { status: 204 }) : refuse(404, 'NoSuchUpload')
    },
  }

  function list({ searchParams }: URL): Response {
    if (searchParams.get('list-type') !== '2') return refuse(400, 'InvalidArgument')
    const after = searchParams.get('continuation-token') ?? searchParams.get('start-after') ?? ''
    const most = Math.min(Number(searchParams.get('max-keys') ?? 1000), 1000)
    const all = [...kept].filter(([key]) => key > after).toSorted(([one], [other]) => (one < other ? -1 : 1))
    const page = all.slice(0, most)
    const files = page.map(([key, { bytes, at }]) => {
      const when = new Date(at).toISOString()
      return `<Contents><Key>${key}</Key><LastModified>${when}</LastModified><ETag>&quot;${md5(bytes)}&quot;</ETag><Size>${String(bytes.length)}</Size><StorageClass>STANDARD</StorageClass></Contents>`
    })
    const more = all.length > page.length
    const next = more ? `<NextContinuationToken>${page.at(-1)?.[0] ?? ''}</NextContinuationToken>` : ''
    return xml(
      `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>${bucket}</Name><IsTruncated>${String(more)}</IsTruncated>${files.join('')}${next}</ListBucketResult>`,
    )
  }

  return {
    kept,
    steps,
    refusals,
    answers,
    unfinished: () => uploads.size,
    forgetUnfinished: () => {
      uploads.clear()
    },
    async send(input, init) {
      const streaming = init?.body instanceof ReadableStream
      const request = new Request(input, { ...init, ...(streaming ? { duplex: 'half' } : {}) })
      const body = new Uint8Array(await request.arrayBuffer())
      if (streaming && !request.headers.has('content-length')) return refuse(411, 'MissingContentLength')
      return handle(request, body)
    },
    phone: (method, url, headers = {}, body) => {
      const length: Record<string, string> = body ? { 'content-length': String(body.length) } : {}
      const sent = body ? { body: new Uint8Array(body) } : {}
      return handle(new Request(url, { method, headers: { ...headers, ...length }, ...sent }), body ?? new Uint8Array())
    },
  }
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const md5 = (bytes: Uint8Array) => createHash('md5').update(bytes).digest('hex')
const tag = (bytes: Uint8Array) => ({ etag: `"${md5(bytes)}"` })
const about = ({ bytes, contentType, at }: Kept) => ({
  ...tag(bytes),
  'content-type': contentType,
  'last-modified': new Date(at).toUTCString(),
})
const xml = (inside: string, status = 200) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>${inside}`, {
    status,
    headers: { 'content-type': 'application/xml' },
  })

/** The bucket may be in the name of the server or at the start of the path. Null for any other. */
function keyIn(url: URL, bucket: string): string | null {
  const account = new URL(R2.endpoint).host
  if (url.host === `${bucket}.${account}`) return decodeURIComponent(url.pathname.slice(1))
  if (url.host !== account || !`${url.pathname}/`.startsWith(`/${bucket}/`)) return null
  return decodeURIComponent(url.pathname.slice(bucket.length + 2))
}

function stepOf(method: string, { searchParams }: URL, key: string): Step | null {
  const kind = key === '' ? 'bucket' : searchParams.has('uploadId') ? 'part' : 'file'
  const steps: Record<string, Step> = {
    'GET bucket': 'list',
    'PUT file': 'put',
    'GET file': 'get',
    'HEAD file': 'head',
    'DELETE file': 'remove',
    'PUT part': 'part',
    'POST part': 'finish',
    'DELETE part': 'stop',
    ...(searchParams.has('delete') ? { 'POST bucket': 'removeMany' } : {}),
    ...(searchParams.has('uploads') ? { 'POST file': 'start' } : {}),
  }
  return steps[`${method} ${kind}`] ?? null
}
