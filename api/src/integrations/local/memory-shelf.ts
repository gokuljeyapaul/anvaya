import type { Shelf } from './shelf'

/** Files that are forgotten when the server stops. */
export function createMemoryShelf(): Shelf {
  const files = new Map<string, { contentType: string; bytes: Blob; storedAt: Date }>()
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
      files.set(path, { contentType, bytes, storedAt: new Date() })
      return true
    },
    remove(path) {
      files.delete(path)
      return Promise.resolve()
    },
    list(after = '', limit) {
      const paths = [...files.keys()].filter((path) => path > after).toSorted()
      const page = paths.slice(0, limit).flatMap((path) => {
        const file = files.get(path)
        return file ? [{ path, bytes: file.bytes.size, storedAt: file.storedAt }] : []
      })
      return Promise.resolve(page)
    },
  }
}
