export { createCloudflareLive, isOpenLine } from './live'
export type { Objects } from './live'
import { MOST_STILLS } from '../copies-port'
import type { CopiesPort, TemporaryPicture } from '../copies-port'
import { AiFailed } from '../ports'
import type { FilesPort } from '../ports'

/**
 * NOT TRIED YET. Written from Cloudflare's published types, without its documents and without an account. Before a
 * family uses it, share one real picture and one real film, and look at what comes back.
 */

type Bytes = ReadableStream<Uint8Array<ArrayBuffer>>
interface Images {
  input: (picture: Bytes) => {
    transform: (to: object) => { output: (as: { format: 'image/jpeg' }) => Promise<{ response: () => Response }> }
  }
}
interface Media {
  input: (film: Bytes) => {
    transform: (to: object) => {
      output: (as: { mode: 'frame'; time: string; format: 'jpg' }) => { response: () => Promise<Response> }
    }
  }
}
export interface Bindings {
  images?: unknown
  media?: unknown
}

const SMALL = { width: 1024, height: 1024, fit: 'scale-down' }
/** What we send as it is, when nobody can make it smaller. */
const FITS_BYTES = 2_000_000
/** One every 10 seconds. A film with more than these has them further apart. */
const SHORTEST_STEP = 10

export function createCloudflareCopies(
  files: Pick<FilesPort, 'read' | 'size'>,
  { images, media }: Bindings,
): CopiesPort {
  async function shrink(path: string): Promise<ArrayBuffer | null> {
    if (!images) return null
    try {
      const smaller = (images as Images).input(await files.read(path)).transform(SMALL)
      const response = (await smaller.output({ format: 'image/jpeg' })).response()
      return response.ok ? await response.arrayBuffer() : null
    } catch {
      return null
    }
  }

  async function asItIs(path: string): Promise<TemporaryPicture | null> {
    const size = await files.size(path)
    if (size === null || size > FITS_BYTES) return null
    const bytes = await new Response(await files.read(path)).arrayBuffer()
    const contentType = typeOf(bytes)
    return contentType && { bytes, contentType }
  }

  /** Null only when it says that there is nothing at that moment. Else a film with a gap would seem to end there. */
  async function still(path: string, seconds: number): Promise<TemporaryPicture | null> {
    const film = (media as Media).input(await files.read(path)).transform(SMALL)
    const made = await film
      .output({ mode: 'frame', time: `${String(seconds)}s`, format: 'jpg' })
      .response()
      .catch(() => null)
    if (made?.status === 400) return null
    const bytes = made?.ok ? await made.arrayBuffer() : new ArrayBuffer(0)
    if (bytes.byteLength === 0) throw noStill()
    return { bytes, contentType: 'image/jpeg' }
  }

  return {
    async smaller(path) {
      const bytes = await shrink(path)
      return bytes ? { bytes, contentType: 'image/jpeg' } : asItIs(path)
    },

    async stills(path, longest) {
      if (!media) return null
      const first = await still(path, 0)
      if (!first) throw noStill()
      if (await still(path, longest + 1)) return null
      // We don't know how long it is, so the steps grow until 8 of them reach its end.
      let step = SHORTEST_STEP
      while (step * MOST_STILLS <= longest && (await still(path, step * MOST_STILLS))) step *= 2
      const found = [first]
      for (let at = 1; at < MOST_STILLS; at += 1) {
        const next = await still(path, at * step)
        if (!next) break
        found.push(next)
      }
      return found
    },
  }
}

/** It may be the film or the service. So it is tried a few times, and then it stays closed. */
const noStill = () => new AiFailed('NoStill', { charged: true, next: 'retry' })

function typeOf(picture: ArrayBuffer): TemporaryPicture['contentType'] | null {
  const start = String.fromCharCode(...new Uint8Array(picture.slice(0, 12)))
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (start.startsWith('\x89PNG')) return 'image/png'
  return start.startsWith('RIFF') && start.endsWith('WEBP') ? 'image/webp' : null
}
