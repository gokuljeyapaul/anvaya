type Fixed = new (bytes: number) => TransformStream<Uint8Array, Uint8Array>

/**
 * To send a stream to a storage that wants to know its size before it begins. A Worker only says it for a stream of a
 * fixed length, and Node for the header.
 */
export function sized(content: ReadableStream<Uint8Array>, bytes: number) {
  const { FixedLengthStream } = globalThis as { FixedLengthStream?: Fixed }
  return {
    body: FixedLengthStream ? content.pipeThrough(new FixedLengthStream(bytes)) : content,
    duplex: 'half',
    headers: { 'content-length': String(bytes) },
  } as const
}

interface Form {
  fields: Record<string, string>
  file: { name: string; type: string; content: ReadableStream<Uint8Array>; bytes: number }
}

/** A form with one file, written by hand: FormData would hold all of the file in memory. */
export function sizedForm({ fields, file }: Form) {
  const mark = `anvaya-${crypto.randomUUID()}`
  const part = (about: string) => `--${mark}\r\ncontent-disposition: form-data; ${about}\r\n`
  const texts = Object.entries(fields).map(([name, value]) => `${part(`name="${name}"`)}\r\n${value}\r\n`)
  const opening = `${part(`name="file"; filename="${file.name}"`)}content-type: ${file.type}\r\n\r\n`
  const before = new TextEncoder().encode(opening)
  const after = new TextEncoder().encode(`\r\n${texts.join('')}--${mark}--\r\n`)
  const whole = file.content.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      start: (out) => {
        out.enqueue(before)
      },
      flush: (out) => {
        out.enqueue(after)
      },
    }),
  )
  const { headers, ...sent } = sized(whole, before.length + file.bytes + after.length)
  return { ...sent, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${mark}` } }
}
