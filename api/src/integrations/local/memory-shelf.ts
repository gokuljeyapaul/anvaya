import type { Shelf } from './shelf'

/** Files that are forgotten when the server stops. */
export function createMemoryShelf(): Shelf {
  const files = new Map<string, { contentType: string; bytes: Blob }>()
  return {
    find(path) {
      const file = files.get(path)
      if (!file) return Promise.resolve(null)
      const { contentType, bytes } = file
      return Promise.resolve({ contentType, size: bytes.size, read: (from, to) => bytes.slice(from, to).stream() })
    },
    async keep({ path, contentType, content }, replace) {
      const bytes = await new Response(content).blob()
      if (!replace && files.has(path)) return false
      files.set(path, { contentType, bytes })
      return true
    },
    remove(path) {
      files.delete(path)
      return Promise.resolve()
    },
  }
}
