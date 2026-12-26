import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { temporaryFolders } from '../support/temporary'

const SLOW = 90_000
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const CONTRACT = { paths: { '/v1/me': { get: { operationId: 'me', responses: {} } } } }
const FIRST = 'create table person (id int primary key, name text);'
const { PATH = '', HOME = '' } = process.env

describe('whether what people have now goes on working', () => {
  const newFolder = temporaryFolders()
  let [last, now, kept] = ['', '', '']

  beforeEach(async () => {
    ;[last, now, kept] = [await newFolder(), await newFolder(), await newFolder()]
    for (const home of [last, now]) {
      await mkdir(join(home, 'docs'))
      await mkdir(join(home, 'db/migrations'), { recursive: true })
      await writeFile(join(home, 'docs/openapi.json'), JSON.stringify(CONTRACT))
      await writeFile(join(home, 'db/migrations/0001_people.sql'), FIRST)
    }
    await cp(join(ROOT, 'scripts/release'), join(now, 'scripts/release'), { recursive: true })
    await writeFile(join(now, 'package.json'), '{ "type": "module" }')
    await symlink(join(ROOT, 'node_modules'), join(now, 'node_modules'))
  })

  async function run(...words: string[]) {
    const [GITHUB_OUTPUT, GITHUB_STEP_SUMMARY] = [join(now, 'output'), join(now, 'summary')]
    await writeFile(GITHUB_OUTPUT, '')
    const { status, stderr } = spawnSync(process.execPath, ['scripts/release/compatible.js', ...words], {
      cwd: now,
      env: { PATH, HOME, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY },
      encoding: 'utf8',
    })
    const summary = await readFile(GITHUB_STEP_SUMMARY, 'utf8').catch(() => stderr)
    return { code: status, summary, outputs: await readFile(GITHUB_OUTPUT, 'utf8') }
  }
  /** What a journey of the last release leaves behind. */
  async function leaves(rows: string) {
    const db = new PGlite()
    await db.exec(FIRST + rows)
    const all = await db.dumpDataDir('none')
    await writeFile(join(kept, 'one.tar'), new Uint8Array(await all.arrayBuffer()))
    await db.close()
  }
  const adds = (sql: string) => writeFile(join(now, 'db/migrations/0002_next.sql'), sql)

  it(
    'says how many migrations are new, so that nothing is tried without need',
    async () => {
      expect(await run('contract', last)).toMatchObject({ code: 0, outputs: 'migrations=0\n' })
      await adds('select 1')
      expect(await run('contract', last)).toMatchObject({ code: 0, outputs: 'migrations=1\n' })
    },
    SLOW,
  )

  it(
    'stops when a page that is open would break, or a migration that ran was touched',
    async () => {
      await writeFile(join(now, 'docs/openapi.json'), '{ "paths": {} }')
      const broken = await run('contract', last)
      expect(broken.code).toBe(1)
      expect(broken.summary).toContain('me: the request GET /v1/me is gone')

      await writeFile(join(now, 'db/migrations/0001_people.sql'), `${FIRST} -- changed`)
      expect((await run('contract', last)).summary).toContain('was changed')
      await rm(join(now, 'db/migrations/0001_people.sql'))
      expect((await run('contract', last)).summary).toContain('is gone')
    },
    SLOW,
  )

  it(
    'tries new migrations on what people made with the last release',
    async () => {
      await leaves(`insert into person values (1, 'Meera'), (2, 'Appa')`)
      await adds('alter table person add column city text')
      const well = await run('data', last, kept)
      expect(well.code, well.summary).toBe(0)
      expect(well.summary).toContain('Nothing is lost: 2 rows')

      await adds('alter table person drop column name')
      const lost = await run('data', last, kept)
      expect(lost.code).toBe(1)
      expect(lost.summary).toContain('The column person.name is gone')

      // It fits only an empty table.
      await adds('alter table person add column city text not null')
      expect((await run('data', last, kept)).code).toBe(1)
    },
    SLOW,
  )

  it(
    'never passes with nothing to try it on',
    async () => {
      expect((await run('data', last, kept)).code).toBe(1)
      await leaves('')
      expect((await run('data', last, kept)).code).toBe(1)
    },
    SLOW,
  )
})
