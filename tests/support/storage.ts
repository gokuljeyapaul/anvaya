import type { FilesPort } from '../../api/src/integrations/ports'
import { createLocalFiles, createMemoryShelf } from '../../api/src/integrations/local'
import type { Bytes } from './made/bytes'
import { VOICES } from './made/voices'

const HOUR_MS = 60 * 60 * 1000
const UPLOAD = 'https://files.test/upload/'
const PLAY = 'https://files.test/play/'

export interface Opened {
  bytes: Uint8Array
  contentType: string
}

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
  const [written, looked]: [string[], string[]] = [[], []]
  const unreadable = new Set<string>()
  const promised = new Map<string, string>()
  let arriving: Promise<unknown> = Promise.resolve()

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
      if (isNew) stored.add(file.path)
      written.push(file.path)
      await storage.afterWriting(file.path)
      return isNew
    },
    async remove(path) {
      if (storage.stuck) throw new Error(`Could not remove ${path}`)
      await arriving
      await shelf.remove(path)
      stored.delete(path)
    },
  })
  const link = (url: string) => Promise.resolve({ url, expiresAt: new Date(Date.now() + HOUR_MS).toISOString() })

  const storage: Storage = Object.assign(files, {
    stored,
    written,
    looked,
    unreadable,
    stuck: false,
    beforeWriting: () => Promise.resolve(),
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
      arriving = arriving.then(() => shelf.keep({ path, contentType, content: new Blob([bytes]).stream() }, false))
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
