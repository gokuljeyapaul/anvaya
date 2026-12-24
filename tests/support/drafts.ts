import type { Draft, DraftStore } from '../../web/src/recording/outbox'

/** A phone's storage, without a phone. */
export function createMemoryDrafts(): DraftStore & { drafts: Map<string, Draft> } {
  const drafts = new Map<string, Draft>()
  return {
    drafts,
    save: (key, draft) => {
      drafts.set(key, draft)
      return Promise.resolve()
    },
    load: (key) => Promise.resolve(drafts.get(key) ?? null),
    remove: (key) => {
      drafts.delete(key)
      return Promise.resolve()
    },
  }
}
