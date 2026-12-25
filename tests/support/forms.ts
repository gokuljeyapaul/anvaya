/** A form that came as a stream, as a real server gets it, read into one that a test can look at. */
export async function withForm(init: RequestInit = {}): Promise<RequestInit> {
  const headers = new Headers(init.headers)
  const type = headers.get('content-type') ?? ''
  if (!(init.body instanceof ReadableStream) || !type.startsWith('multipart/form-data')) return init
  const form = await new Response(init.body as BodyInit, { headers: { 'content-type': type } }).formData()
  // Whoever sends it on writes these again.
  headers.delete('content-type')
  headers.delete('content-length')
  return { ...init, headers, body: form }
}
