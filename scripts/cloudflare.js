import process from 'node:process'

/** What we call our connection to the database, and our bucket, at Cloudflare. */
export const NAME = 'anvaya'
const PATIENCE_MS = 60_000

/**
 * Asks Cloudflare. A secret goes in the body or a header, never on a command line, and what it answers is for the
 * caller only: it can name our database.
 *
 * @param {string} method
 * @param {string} path within our account
 * @param {unknown} [body]
 * @returns {Promise<{ ok: boolean, result: any, error: number }>} `error` is its own number for what went wrong
 */
export async function ask(method, path, body) {
  const { CLOUDFLARE_ACCOUNT_ID = '', CLOUDFLARE_API_TOKEN = '' } = process.env
  const account = encodeURIComponent(CLOUDFLARE_ACCOUNT_ID.trim())
  try {
    const answer = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
      method,
      headers: { authorization: `Bearer ${CLOUDFLARE_API_TOKEN.trim()}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(PATIENCE_MS),
    })
    const { success, result, errors } = await answer.json()
    return { ok: answer.ok && success === true, result, error: errors?.[0]?.code ?? answer.status }
  } catch {
    return { ok: false, result: null, error: 0 }
  }
}

/** Every connection to a database with our name. There should be one. */
export async function ourHyperdrives() {
  // An account can't have more than a hundred.
  const { ok, result } = await ask('GET', '/hyperdrive/configs?per_page=100')
  return ok && Array.isArray(result) ? result.filter(({ name }) => name === NAME) : null
}

/** @param {string} what */
export function say(what) {
  process.stdout.write(`${what}\n`)
}

/**
 * @param {string} why
 * @returns {never}
 */
export function stop(why) {
  say(why)
  process.exit(1)
}
