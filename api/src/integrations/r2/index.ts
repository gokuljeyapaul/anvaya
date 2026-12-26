import { createHash } from 'node:crypto'
import { whenStatus } from '../http-failed'
import { LINK_LASTS_S } from '../link-times'
import type { FilesPort } from '../ports'
import { safe } from '../safe-path'
import { sendFile } from './big-file'
import { createBucket } from './bucket'
import type { Bucket, R2Needs } from './bucket'
import { allIn, escaped, textIn } from './xml'

/** The most that R2 removes or lists at once. */
const MOST_AT_ONCE = 1000

/** A browser asks R2 itself, and would keep the file for as long as it likes. */
const NOT_KEPT = { 'response-cache-control': 'private, no-store' }

/** One private bucket. Phones send and play files straight from it, by short-lived links. */
export function createR2Files(needs: R2Needs): FilesPort {
  const bucket = createBucket(needs)

  /** Null when there is no such file. When R2 is down, it fails: a file taken for gone would be cleared away. */
  async function size(path: string): Promise<number | null> {
    const found = await bucket.ask('HEAD', { path: safe(path) }).catch(whenStatus(404, () => null))
    if (!found) return null
    const bytes = found.headers.get('content-length')
    if (bytes === null) throw new Error('R2 did not say how big a file is')
    return Number(bytes)
  }

  return {
    size,
    exists: async (path) => (await size(path)) !== null,
    async uploadLink({ path, contentType, bytes }) {
      // So a link that is used again can't replace what is already there.
      const headers = { 'content-type': contentType, 'if-none-match': '*', 'content-length': String(bytes) }
      return Promise.resolve(bucket.link('PUT', safe(path), LINK_LASTS_S.toSend, { headers }))
    },
    async playLink(path) {
      return Promise.resolve(bucket.link('GET', safe(path), LINK_LASTS_S.toPlay, { query: NOT_KEPT }))
    },
    async read(path, part) {
      const headers: Record<string, string> = part ? { range: `bytes=${String(part.from)}-${String(part.to - 1)}` } : {}
      const { status, body } = await bucket.ask('GET', { path: safe(path), headers })
      if (part && status !== 206) throw new Error('R2 gave the whole file instead of a part')
      return body ?? new Blob([]).stream()
    },
    async write({ path, content, contentType }) {
      await bucket.ask('PUT', { path: safe(path), headers: { 'content-type': contentType }, body: content })
    },
    writeStream: async (file) => sendFile(bucket, { ...file, path: safe(file.path) }),
    async copy(from, to) {
      const headers = { 'x-amz-copy-source': `/${needs.bucket}/${safe(from)}` }
      const answer = await (await bucket.ask('PUT', { path: safe(to), headers })).text()
      // It may fail halfway, and say so inside a good answer.
      if (!answer.includes('<CopyObjectResult')) throw new Error('R2 could not copy a file')
    },
    async remove(paths) {
      const [only] = paths
      if (paths.length === 1 && only !== undefined) await bucket.ask('DELETE', { path: safe(only) })
      else
        for (let i = 0; i < paths.length; i += MOST_AT_ONCE) await removeMany(bucket, paths.slice(i, i + MOST_AT_ONCE))
    },
    async list({ after, limit }) {
      const query = {
        'list-type': '2',
        'max-keys': String(Math.min(limit, MOST_AT_ONCE)),
        ...(after === undefined ? {} : { 'start-after': after }),
      }
      const answer = await (await bucket.ask('GET', { query })).text()
      // Anything else would look like an empty bucket, and everything in it as missing.
      if (!answer.includes('<ListBucketResult')) throw new Error('R2 gave no list of files')
      return allIn(answer, 'Contents').map((file) => ({
        path: textIn(file, 'Key'),
        bytes: Number(textIn(file, 'Size')),
        storedAt: new Date(textIn(file, 'LastModified')).toISOString(),
      }))
    },
  }
}

async function removeMany(bucket: Bucket, paths: string[]): Promise<void> {
  const files = paths.map((path) => `<Object><Key>${escaped(safe(path))}</Key></Object>`)
  const body = `<Delete><Quiet>true</Quiet>${files.join('')}</Delete>`
  // S3 asks for this, so that half a list is never taken for all of it.
  const headers = { 'content-md5': createHash('md5').update(body).digest('base64') }
  const answer = await (await bucket.ask('POST', { query: { delete: '' }, headers, body })).text()
  // It says so inside a good answer when only some could be removed.
  if (!answer.includes('<DeleteResult') || answer.includes('<Error>')) throw new Error('R2 could not remove every file')
}
