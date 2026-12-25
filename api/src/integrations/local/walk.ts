import type { Dirent } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

/** What a kept file is made of, so never a folder of its own. */
const PARTS = ['content', 'type']

/** Every folder below this one, as a path. Each comes before what is inside it, and siblings in order. */
export function walk(root: string, after?: string): AsyncGenerator<string> {
  return walkFrom(root, [], after?.split('/') ?? [])
}

/** `after` is what is left of the path to go on from. Whatever comes before it is not even opened. */
async function* walkFrom(root: string, here: string[], after: string[]): AsyncGenerator<string> {
  const [from = '', ...rest] = after
  const folders = await foldersIn(join(root, ...here))
  for (const name of folders.filter((one) => one >= from).toSorted()) {
    const path = [...here, name]
    if (name !== from) yield path.join('/')
    yield* walkFrom(root, path, name === from ? rest : [])
  }
}

async function foldersIn(folder: string): Promise<string[]> {
  let found: Dirent[]
  try {
    found = await readdir(folder, { withFileTypes: true })
  } catch (error) {
    // Nothing has been kept yet, or it was removed while we were looking.
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }
  return found.filter((one) => one.isDirectory() && !PARTS.includes(one.name)).map(({ name }) => name)
}
