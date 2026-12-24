import type { FilesPort } from '../ports'

const HOUR_MS = 60 * 60 * 1000
const UPLOAD = 'https://files.test/upload/'

/** In-memory private storage. `receive` is the phone finishing an upload. */
export function createFakeFiles(): FilesPort & { receive: (uploadUrl: string) => void } {
  const stored = new Set<string>()
  const expiresAt = () => new Date(Date.now() + HOUR_MS).toISOString()

  return {
    receive: (uploadUrl) => {
      if (!uploadUrl.startsWith(UPLOAD)) throw new Error('Not an upload link')
      stored.add(uploadUrl.slice(UPLOAD.length))
    },
    uploadLink: ({ path }) => Promise.resolve({ url: UPLOAD + path, expiresAt: expiresAt() }),
    playLink: (path) => Promise.resolve({ url: `https://files.test/play/${path}`, expiresAt: expiresAt() }),
    exists: (path) => Promise.resolve(stored.has(path)),
    read: (path) => Promise.resolve(new Blob([path]).stream()),
    write: ({ path }) => {
      stored.add(path)
      return Promise.resolve()
    },
    remove: (paths) => {
      for (const path of paths) stored.delete(path)
      return Promise.resolve()
    },
  }
}
