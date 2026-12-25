import type { FilesPort } from '../ports'
import { createLinks, FILES_AT } from './links'
import { play } from './play'
import type { Shelf } from './shelf'

export interface LocalFiles extends FilesPort {
  /** Answers a phone that follows one of our links. */
  respond: (request: Request) => Promise<Response>
}

/** Private storage on this machine. Phones use it as they will use R2: by short-lived links. */
export function createLocalFiles(shelf: Shelf): LocalFiles {
  const links = createLinks()

  async function upload(path: string, contentType: string, request: Request): Promise<Response> {
    if (!request.body) return refuse(400)
    const content = request.body.pipeThrough(wholeOnly(request.headers.get('content-length')))
    try {
      return new Response(null, { status: (await shelf.keep({ path, contentType, content }, false)) ? 200 : 409 })
    } catch (error) {
      if (error instanceof HalfAFile || request.signal.aborted) return refuse(400)
      throw error
    }
  }

  return {
    async uploadLink({ path, contentType }) {
      return Promise.resolve(links.make({ path: safe(path), may: 'upload', contentType }))
    },
    async playLink(path) {
      return Promise.resolve(links.make({ path: safe(path), may: 'play', contentType: '' }))
    },
    exists: async (path) => (await shelf.find(safe(path))) !== null,
    async read(path) {
      const kept = await shelf.find(safe(path))
      if (!kept) throw new Error('There is no such file')
      return kept.read(0, kept.size)
    },
    async write({ path, content, contentType }) {
      await shelf.keep({ path: safe(path), contentType, content: new Blob([content]).stream() }, true)
    },
    async remove(paths) {
      for (const path of paths) await shelf.remove(safe(path))
    },

    async respond(request) {
      const pass = links.read(new URL(request.url).pathname.slice(FILES_AT.length))
      const wanted = { PUT: 'upload', GET: 'play' }[request.method]
      if (pass?.may !== wanted || !pass) return refuse(403)
      if (pass.may === 'upload') return upload(pass.path, pass.contentType, request)
      const kept = await shelf.find(pass.path)
      return kept ? play(kept, request.headers.get('range')) : refuse(404)
    },
  }
}

const refuse = (status: number) => new Response(null, { status })

/** Our own paths are only letters, numbers, dashes and slashes, so one that could leave the folder is refused. */
function safe(path: string): string {
  if (!/^[\w-]+(?:\/[\w-]+)*$/.test(path)) throw new Error('Not a path to a file')
  return path
}

class HalfAFile extends Error {}

/** Breaks off when fewer bytes arrive than were promised, or none. */
function wholeOnly(promised: string | null): TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>> {
  let size = 0
  return new TransformStream({
    transform(chunk, out) {
      size += chunk.byteLength
      out.enqueue(chunk)
    },
    flush(out) {
      if (size === 0 || (promised !== null && size !== Number(promised))) out.error(new HalfAFile())
    },
  })
}
