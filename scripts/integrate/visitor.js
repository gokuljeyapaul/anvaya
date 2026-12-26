/**
 * Somebody with a browser of their own, whose cookies we keep.
 *
 * @param {{ url: string, origin: string, contract: Record<string, { method: string, path: string }>, headers: Record<string, string> | '' }} where
 * `headers` go along with each request
 */
export function visitorOf({ url, origin, contract, headers: always }) {
  /** What the browser would keep, and we have to give back. @type {Map<string, string>} */
  const cookies = new Map()
  /** @param {string} method @param {string} path @param {object} [body] @param {Record<string, string> | ''} [link] instead of the cookies */
  async function does(method, path, body, link) {
    const answer = await fetch(`${url}/v1${path}`, {
      method,
      headers: {
        origin,
        cookie: link ? '' : [...cookies].map((one) => one.join('=')).join('; '),
        ...(body && { 'content-type': 'application/json' }),
        ...always,
        ...link,
      },
      ...(body && { body: JSON.stringify(body) }),
    })
    for (const one of answer.headers.getSetCookie()) {
      const [name = '', value = ''] = one.split(';')[0]?.split(/=(.*)/s) ?? []
      cookies.set(name, value)
    }
    if (!answer.ok) throw new Error(`${method} ${path} answered ${answer.status}`)
    return answer.status === 204 ? null : answer.json()
  }
  return {
    does,
    /** @type {import('./family.js').Call} */
    async call(name, input = {}) {
      const asked = contract[name]
      if (!asked) throw new Error(`The backend has no ${name}`)
      const rest = { ...input }
      const path = asked.path.replaceAll(/:(\w+)/g, (_, one) => {
        delete rest[one]
        return encodeURIComponent(String(input[one]))
      })
      return does(asked.method, path, asked.method === 'GET' ? undefined : rest)
    },
    /** So that a phone of theirs can be signed in already. */
    session: () => [...cookies],
  }
}
