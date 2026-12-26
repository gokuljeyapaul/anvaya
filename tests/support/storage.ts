import type { FilesPort } from '../../api/src/integrations/ports'
import { createLocalFiles, createMemoryShelf } from '../../api/src/integrations/local'
import type { Bytes } from './made/bytes'
import { VOICES } from './made/voices'

const HOUR_MS = 60 * 60 * 1000
/** Where the bucket says which database it belongs to. */
export const ABOUT = 'about/'
export const PAIR = `${ABOUT}pair`
const UPLOAD = 'https://files.test/upload/'
const PLAY = 'https://files.test/play/'

export interface Opened {
  bytes: Uint8Array
  contentType: string
}

export interface StoredFile {
  path: string
  bytes: number
  storedAt: string
}

/** Outside, cleaning a file takes a moment too. So nothing passes here that uses one before it is ready. */
const WRITING_MS = 50

/** Real storage gives as many as it likes, up to what was asked for. */
const PAGE = 3

export interface Storage extends FilesPort {
  /** The phone finishing an upload. A file that is already there is never replaced. */
  receive: (uploadUrl: string, file?: Bytes) => void
  /** What somebody gets from a link. Null when the file is gone. */
  open: (playUrl: string) => Promise<Opened | null>
  /** The path of every file kept. */
  stored: ReadonlySet<string>
  /** Every file written, in order. */
  written: string[]
  /** Every file looked at, in order. */
  looked: string[]
  /** True while files can't be removed. */
  stuck: boolean
  /** Files that can't be removed, while others can. */
  stuckOn: Set<string>
  /** True while the files can't be listed. */
  unlisted: boolean
  /** Runs just after a page of files was listed, before anyone has seen it. */
  afterListing: () => Promise<void>
  /** Runs just before a file is removed. */
  beforeRemoving: () => Promise<void>
  /** A page at a time, in order. A page may be shorter than was asked for. An empty one is the end. */
  list: (page: { after?: string; limit: number }) => Promise<StoredFile[]>
  /** A file nobody knows about. */
  lose: (path: string, bytes?: number) => Promise<void>
  /** A file that disappears, as if somebody had removed it by hand. */
  vanish: (path: string) => Promise<void>
  /** Makes every file this much older. */
  age: (ms: number) => void
  /** Files nobody can read for now. */
  unreadable: Set<string>
  /** Runs just before our own code writes a file. */
  beforeWriting: () => Promise<void>
  /** Runs just after our own code has written a file, before it can note that down. */
  afterWriting: (path: string) => Promise<void>
}

/** Private storage in memory, with real bytes. The shelf is the build machine's own, so it does what that does. */
export function createStorage(): Storage {
  const shelf = createMemoryShelf()
  const stored = new Set<string>()
  const kept = new Map<string, { bytes: number; at: number }>()
  const stuckOn = new Set<string>()
  const [written, looked]: [string[], string[]] = [[], []]
  const unreadable = new Set<string>()
  const ours = new Map<string, number>()
  const promised = new Map<string, string>()
  let arriving: Promise<unknown> = Promise.resolve()

  const forget = (path: string) => {
    stored.delete(path)
    kept.delete(path)
    ours.delete(path)
  }
  const files = createLocalFiles({
    ...shelf,
    async find(path) {
      await arriving
      looked.push(path)
      if (unreadable.has(path)) throw new Error(`Could not read ${path}`)
      return shelf.find(path)
    },
    async keep(file, replace) {
      await arriving
      await storage.beforeWriting()
      const isNew = await shelf.keep(file, replace)
      // What we keep there for ourselves is no file of a family.
      if (file.path.startsWith(ABOUT)) {
        ours.set(file.path, Date.now())
        return isNew
      }
      if (isNew) stored.add(file.path)
      if (isNew || replace) kept.set(file.path, { bytes: (await shelf.find(file.path))?.size ?? 0, at: Date.now() })
      written.push(file.path)
      await storage.afterWriting(file.path)
      return isNew
    },
    async remove(path) {
      await storage.beforeRemoving()
      if (storage.stuck || stuckOn.has(path)) throw new Error(`Could not remove ${path}`)
      await arriving
      await shelf.remove(path)
      forget(path)
    },
  })
  const link = (url: string) => Promise.resolve({ url, expiresAt: new Date(Date.now() + HOUR_MS).toISOString() })

  const storage: Storage = Object.assign(files, {
    stored,
    written,
    looked,
    unreadable,
    stuckOn,
    stuck: false,
    unlisted: false,
    afterListing: () => Promise.resolve(),
    beforeRemoving: () => Promise.resolve(),
    beforeWriting: () => new Promise<void>((resolve) => setTimeout(resolve, WRITING_MS)),
    afterWriting: () => Promise.resolve(),
    uploadLink: ({ path, contentType }: { path: string; contentType: string }) => {
      promised.set(path, contentType)
      return link(UPLOAD + path)
    },
    playLink: (path: string) => link(PLAY + path),
    receive: (uploadUrl: string, file?: Bytes) => {
      const path = uploadUrl.slice(UPLOAD.length)
      const contentType = promised.get(path)
      if (!uploadUrl.startsWith(UPLOAD) || contentType === undefined) throw new Error('Not an upload link')
      const bytes = file ?? VOICES[contentType]?.() ?? new Uint8Array(1)
      if (stored.has(path)) return
      stored.add(path)
      kept.set(path, { bytes: bytes.length, at: Date.now() })
      arriving = arriving.then(() => shelf.keep({ path, contentType, content: new Blob([bytes]).stream() }, false))
    },
    async list({ after = '', limit }: { after?: string; limit: number }) {
      if (storage.unlisted) throw new Error(`Could not list ${[...kept.keys()].join(', ')}`)
      const all = [...kept, ...[...ours].map(([path, at]) => [path, { bytes: 1, at }] as const)]
      const page = all
        .filter(([path]) => path > after)
        .toSorted(([one], [other]) => (one < other ? -1 : 1))
        .slice(0, Math.min(limit, PAGE))
        .map(([path, { bytes, at }]) => ({ path, bytes, storedAt: new Date(at).toISOString() }))
      await storage.afterListing()
      return page
    },
    async lose(path: string, bytes = 1) {
      await shelf.keep({ path, contentType: 'image/jpeg', content: new Blob([new Uint8Array(bytes)]).stream() }, false)
      stored.add(path)
      kept.set(path, { bytes, at: Date.now() })
    },
    async vanish(path: string) {
      await arriving
      await shelf.remove(path)
      forget(path)
    },
    age: (ms: number) => {
      for (const file of kept.values()) file.at -= ms
      for (const [path, at] of ours) ours.set(path, at - ms)
    },
    async open(playUrl: string) {
      await arriving
      if (!playUrl.startsWith(PLAY)) throw new Error('Not a play link')
      const kept = await shelf.find(playUrl.slice(PLAY.length))
      if (!kept) return null
      const bytes = new Uint8Array(await new Response(kept.read(0, kept.size)).arrayBuffer())
      return { bytes, contentType: kept.contentType }
    },
  })
  return storage
}
