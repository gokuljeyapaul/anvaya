import type { Bucket } from './bucket'
import { piecesOf } from './pieces'
import { escaped, textIn } from './xml'

/** R2 wants every piece but the last to be the same size, and at least 5 MB. A Worker has 128 MB for everybody. */
const PIECE_BYTES = 8 * 1024 * 1024

interface File {
  path: string
  content: ReadableStream<Uint8Array<ArrayBuffer>>
  contentType: string
  bytes: number
}

/** Sends a file without ever holding all of it. Nothing can be read before all of it is there. */
export async function sendFile(bucket: Bucket, { path, content, contentType, bytes }: File): Promise<void> {
  const pieces = piecesOf(content, bytes, PIECE_BYTES)
  const headers = { 'content-type': contentType }
  if (bytes > PIECE_BYTES) {
    await sendInPieces(bucket, { path, headers, pieces })
    return
  }
  const whole = []
  for await (const piece of pieces) whole.push(piece)
  await bucket.ask('PUT', { path, headers, body: new Blob(whole) })
}

interface InPieces {
  path: string
  headers: Record<string, string>
  pieces: AsyncIterable<Uint8Array<ArrayBuffer>>
}

async function sendInPieces(bucket: Bucket, { path, headers, pieces }: InPieces): Promise<void> {
  const started = await bucket.ask('POST', { path, headers, query: { uploads: '' } })
  const uploadId = textIn(await started.text(), 'UploadId')
  try {
    const parts: string[] = []
    for await (const body of pieces) {
      const number = String(parts.length + 1)
      const kept = await bucket.ask('PUT', { path, body, query: { partNumber: number, uploadId } })
      const mark = escaped(kept.headers.get('etag') ?? '')
      parts.push(`<Part><PartNumber>${number}</PartNumber><ETag>${mark}</ETag></Part>`)
    }
    const body = `<CompleteMultipartUpload>${parts.join('')}</CompleteMultipartUpload>`
    const finished = await bucket.ask('POST', { path, body, query: { uploadId } })
    // R2 may start with a good answer, and only then find out that it failed.
    if (!(await finished.text()).includes('<CompleteMultipartUploadResult')) throw new Error('R2 lost a big file')
  } catch (error) {
    // Pieces that nobody finishes are kept, and paid for. What went wrong first matters more than this.
    await bucket.ask('DELETE', { path, query: { uploadId } }).catch(() => undefined)
    throw error
  }
}
