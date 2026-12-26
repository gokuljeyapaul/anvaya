import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestProject } from 'vitest/node'
import { migrate } from './migrate'

declare module 'vitest' {
  export interface ProvidedContext {
    preparedDatabase: string
  }
}

/** Runs once before all tests. Each test file loads this copy, which is far quicker than starting from nothing. */
export default async function prepareDatabase(project: TestProject): Promise<() => Promise<void>> {
  const folder = await mkdtemp(join(tmpdir(), 'anvaya-tests-'))
  const removeIt = () => rm(folder, { recursive: true, force: true })
  const file = join(folder, 'database.tar')
  try {
    const db = await migrate()
    await writeFile(file, new Uint8Array(await (await db.dumpDataDir('none')).arrayBuffer()))
    await db.close()
  } catch (error) {
    // Nobody takes it away for us when this never ends well.
    await removeIt()
    throw error
  }
  project.provide('preparedDatabase', file)
  return removeIt
}
