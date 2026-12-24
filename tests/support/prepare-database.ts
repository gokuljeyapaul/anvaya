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
  const db = await migrate()
  const file = join(folder, 'database.tar')
  await writeFile(file, new Uint8Array(await (await db.dumpDataDir('none')).arrayBuffer()))
  await db.close()
  project.provide('preparedDatabase', file)
  return () => rm(folder, { recursive: true })
}
