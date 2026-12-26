// Loaded into every program of a live test before it starts. Whatever it would ask Supabase or R2 goes to the stand-ins
// instead, at FAR_AWAY on this machine, and nothing else leaves.
/* global process, URL, Request, ReadableStream, fetch */
const real = fetch

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (['localhost', '127.0.0.1'].includes(url.hostname)) return real(input, init)
  if (!/\.(?:supabase\.co|r2\.cloudflarestorage\.com)$/.test(url.hostname)) throw new Error('Nobody lives there')
  const streaming = init?.body instanceof ReadableStream ? { duplex: 'half' } : {}
  const request = new Request(input, { ...init, ...streaming })
  const headers = { ...Object.fromEntries(request.headers), 'x-far-away': url.href }
  delete headers['content-length']
  const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.arrayBuffer()
  return real(process.env.FAR_AWAY, { method: request.method, headers, body })
}
