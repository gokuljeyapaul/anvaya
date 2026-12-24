import type { FilesPort } from '../ports'

const HOUR_MS = 60 * 60 * 1000
const UPLOAD = 'https://files.test/upload/'

export interface FakeFiles extends FilesPort {
  /** The phone finishing an upload. */
  receive: (uploadUrl: string) => void
  /** The path of every file kept. */
  stored: ReadonlySet<string>
  /** True while files can't be removed. */
  stuck: boolean
}

/** In-memory private storage. */
export function createFakeFiles(): FakeFiles {
  const stored = new Set<string>()
  const expiresAt = () => new Date(Date.now() + HOUR_MS).toISOString()

  const fake: FakeFiles = {
    stored,
    stuck: false,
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
      if (fake.stuck) return Promise.reject(new Error(`Could not remove ${String(paths)}`))
      for (const path of paths) stored.delete(path)
      return Promise.resolve()
    },
  }
  return fake
}
