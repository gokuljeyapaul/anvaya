import { describe, expect, it } from 'vitest'
import type { FilesPort } from '../../api/src/integrations/ports'
import { openProviders } from '../support/providers'
import type { Settings } from '../support/providers'
import { createStandInR2, filesInR2 } from '../support/r2'
import type { StoredFile } from '../support/storage'
import { temporaryFolders } from '../support/temporary'

const SLOW = 30_000
const open = openProviders()
const newFolder = temporaryFolders()

/** Some inside others, as a clean copy is inside its upload. */
const PATHS = ['b/one', 'b/one/clean', 'a/two', 'a-b/three', 'b/read-aloud/four', 'c/five', 'c/six']

async function storage(settings: Settings) {
  if (settings.FILES === 'r2') return pagesOf(await filesInR2(createStandInR2()), () => Promise.resolve())
  const { files, close } = await open(settings)
  return pagesOf(files, close)
}

function pagesOf(files: FilesPort, close: () => Promise<void>) {
  const { list } = files as unknown as {
    list?: (page: { after?: string; limit: number }) => Promise<StoredFile[]>
  }
  expect(list, 'list from the file storage').toBeTypeOf('function')
  const page = async (limit: number, after?: string) =>
    (await list?.call(files, { limit, ...(after === undefined ? {} : { after }) })) ?? []
  const write = (path: string, bytes: number) =>
    files.write({ path, content: new ArrayBuffer(bytes), contentType: 'image/jpeg' })
  return { page, write, remove: (path: string) => files.remove([path]), close }
}

describe.each(['memory', 'folder', 'r2'])('listing the files kept in %s', (where) => {
  const settings = async () => ({ DATABASE: where, FILES: where, DATA_FOLDER: await newFolder() })

  it(
    'gives each once, a page at a time, with how big it is and since when it is there',
    async () => {
      const before = Date.now()
      const { page, write } = await storage(await settings())
      expect(await page(10)).toEqual([])
      for (const [i, path] of PATHS.entries()) await write(path, 100 + i)

      for (const limit of [1, 2, 3, 100]) {
        const found: StoredFile[] = []
        for (let next = await page(limit); next.length > 0; next = await page(limit, found.at(-1)?.path)) {
          expect(next.length).toBeLessThanOrEqual(limit)
          found.push(...next)
          expect(found.length).toBeLessThanOrEqual(PATHS.length)
        }
        expect(found.map(({ path }) => path).toSorted()).toEqual(PATHS.toSorted())
        for (const { path, bytes, storedAt } of found) {
          expect(bytes).toBe(100 + PATHS.indexOf(path))
          expect(storedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/)
          expect(Date.parse(storedAt)).toBeGreaterThan(before - 2000)
          expect(Date.parse(storedAt)).toBeLessThan(Date.now() + 2000)
        }
      }
    },
    SLOW,
  )

  it(
    'goes on from a file that has been removed since',
    async () => {
      const { page, write, remove } = await storage(await settings())
      for (const path of PATHS) await write(path, 1)
      const first = await page(3)
      for (const { path } of first) await remove(path)
      const rest = await page(100, first.at(-1)?.path)
      expect(new Set([...first, ...rest].map(({ path }) => path))).toEqual(new Set(PATHS))
      expect(rest).toHaveLength(4)
    },
    SLOW,
  )
})

it(
  'a folder still knows since when each file is there after a restart',
  async () => {
    const settings = { DATABASE: 'folder', FILES: 'folder', DATA_FOLDER: await newFolder() }
    const first = await storage(settings)
    await first.write('a/one', 5)
    const before = await first.page(10)
    await first.close()
    expect(await (await storage(settings)).page(10)).toEqual(before)
  },
  SLOW,
)
