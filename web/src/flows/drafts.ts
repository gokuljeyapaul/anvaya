import type { Draft, DraftStore } from '../recording/outbox'

/** Some browsers keep nothing, as in a private window. Then a recording lives as long as the page, and can still be sent. */
export function inMemoryIfNeeded(phone: DraftStore): DraftStore {
  const memory = new Map<string, Draft>()
  return {
    async save(key, draft) {
      try {
        await phone.save(key, draft)
        memory.delete(key)
      } catch {
        memory.set(key, draft)
      }
    },
    async load(key) {
      return memory.get(key) ?? (await phone.load(key).catch(() => null))
    },
    async remove(key) {
      memory.delete(key)
      await phone.remove(key).catch(() => null)
    },
  }
}
