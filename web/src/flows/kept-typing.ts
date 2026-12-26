import type { Overheard } from './overheard'

interface KeptTypingNeeds {
  /** Of the page they are on. */
  address: () => string
  overheard: Pick<Overheard, 'watch'>
}

/**
 * What somebody has typed or chosen in a field, outside of its page. A page is covered when nobody can be reached for a
 * minute, and then its fields go. It is forgotten when they go somewhere else, sign out, or are somebody else.
 */
export interface KeptTyping {
  of: <T>(name: string, start: T) => T
  keep: (name: string, value: unknown) => void
}

export function createKeptTyping({ address, overheard }: KeptTypingNeeds): KeptTyping {
  const kept = new Map<string, unknown>()
  let at: string | null = null
  let whose: string | null = null

  function here() {
    if (at !== address()) kept.clear()
    at = address()
    return kept
  }

  overheard.watch((now) => {
    if (now.who !== 'person' && now.who !== 'nobody') return
    const id = now.who === 'person' ? now.id : null
    if (id !== whose) kept.clear()
    whose = id
  })

  return {
    // Whoever reads it says what they had kept there.
    of: <T>(name: string, start: T) => (here().has(name) ? (kept.get(name) as T) : start),
    keep(name, value) {
      here().set(name, value)
    },
  }
}
