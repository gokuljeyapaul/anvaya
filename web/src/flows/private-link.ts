interface Page {
  location: { hash: string; pathname: string }
  history: { state: unknown; replaceState: (state: unknown, title: string, path: string) => void }
}

/**
 * What follows `#` in a private link. It goes out of the address at once, so that nobody sees or copies it there. This
 * tab still has it after a reload, because old phones close pages by themselves. It never goes into `localStorage`.
 */
export function takeSecret({ location, history }: Page): string | null {
  const fresh = location.hash.slice(1)
  if (fresh !== '') {
    history.replaceState({ secret: fresh }, '', location.pathname)
    return fresh
  }
  const { state } = history
  const kept = typeof state === 'object' && state !== null && 'secret' in state ? state.secret : null
  return typeof kept === 'string' ? kept : null
}

/** The name under which this phone keeps a recording. Nobody can get the link back from it. */
export async function keyFor(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return `answer-${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`
}
