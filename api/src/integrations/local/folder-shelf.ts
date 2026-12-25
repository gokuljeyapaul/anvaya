import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import type { Stats } from 'node:fs'
import { link, mkdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { Listed, Shelf } from './shelf'
import { walk } from './walk'

/** Keeps each file as a folder holding its content and its type. */
export async function createFolderShelf(folder: string): Promise<Shelf> {
  const arriving = join(folder, 'arriving')
  // Whatever was still arriving when the server stopped never will.
  await rm(arriving, { recursive: true, force: true })
  await mkdir(arriving, { recursive: true })
  const placeOf = (path: string) => {
    const place = join(folder, 'kept', path)
    return { place, content: join(place, 'content'), type: join(place, 'type') }
  }

  return {
    async find(path) {
      const { content, type } = placeOf(path)
      const size = await sizeOf(content)
      if (size === null) return null
      return {
        contentType: await readFile(type, 'utf8'),
        size,
        read: (from, to) =>
          to > from
            ? (Readable.toWeb(createReadStream(content, { start: from, end: to - 1 })) as ReadableStream<
                Uint8Array<ArrayBuffer>
              >)
            : new Blob().stream(),
      }
    },

    async keep(file, replace) {
      const { place, content, type } = placeOf(file.path)
      const whole = join(arriving, randomUUID())
      try {
        await writeFile(whole, file.content, { flush: true })
        await mkdir(place, { recursive: true })
        await writeFile(type, file.contentType)
        // Unlike a rename, a link never takes the place of a file that arrived a moment earlier.
        await (replace ? rename(whole, content) : link(whole, content))
        return true
      } catch (error) {
        if (codeOf(error) === 'EEXIST') return false
        throw error
      } finally {
        await rm(whole, { force: true })
      }
    },

    async remove(path) {
      const { place, content, type } = placeOf(path)
      for (const part of [content, type]) await rm(part, { force: true })
      // Fails when another file is kept further inside, or nothing was ever here. Both are fine.
      await rmdir(place).catch(() => null)
    },

    async list(after, limit) {
      const page: Listed[] = []
      for await (const path of walk(join(folder, 'kept'), after)) {
        const found = await lookAt(placeOf(path).content)
        if (found) page.push({ path, bytes: found.size, storedAt: found.mtime })
        if (page.length === limit) break
      }
      return page
    },
  }
}

const sizeOf = async (file: string) => (await lookAt(file))?.size ?? null

/** Null when it isn't there. */
async function lookAt(file: string): Promise<Stats | null> {
  try {
    return await stat(file)
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(codeOf(error))) return null
    throw error
  }
}

function codeOf(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : ''
}
