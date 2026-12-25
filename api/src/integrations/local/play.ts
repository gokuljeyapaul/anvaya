import type { Kept } from './shelf'

/** Sends a file, or the part of it a player asked for. */
export function play({ contentType, size, read }: Kept, range: string | null): Response {
  const headers = new Headers({
    'accept-ranges': 'bytes',
    'cache-control': 'private, no-store',
    'content-type': contentType,
    'x-content-type-options': 'nosniff',
  })
  const part = partOf(range, size)
  if (part && part.from >= part.to) {
    headers.set('content-range', `bytes */${String(size)}`)
    return new Response(null, { status: 416, headers })
  }
  const { from, to } = part ?? { from: 0, to: size }
  headers.set('content-length', String(to - from))
  if (part) headers.set('content-range', `bytes ${String(from)}-${String(to - 1)}/${String(size)}`)
  return new Response(read(from, to), { status: part ? 206 : 200, headers })
}

/** Null when the whole file should be sent, which is also a fair answer to several parts at once. */
function partOf(range: string | null, size: number): { from: number; to: number } | null {
  const [, first = '', last = ''] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? []
  if (first === '') return last === '' ? null : { from: Math.max(0, size - Number(last)), to: size }
  if (last === '') return { from: Number(first), to: size }
  return Number(last) < Number(first) ? null : { from: Number(first), to: Math.min(size, Number(last) + 1) }
}
