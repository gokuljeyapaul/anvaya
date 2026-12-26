import { readdir, readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import all from '../../vitest.config'
import config from '../in-parts.config'
import { ByLength, deal, LONGEST } from '../support/dealt'
import { inside, listIn, readWorkflow, stepsOf, textOf, words, workflowNames } from '../support/workflow'
import type { Settings } from '../support/workflow'

const testsJob = async () => inside(inside((await readWorkflow('pull-request.yml')).jobs).tests)
const partsIn = (job: Settings) => listIn(inside(inside(job.strategy).matrix).shard)
const COMMAND = 'npm test'
const CONFIG = 'tests/in-parts.config.ts'

async function allFiles(): Promise<string[]> {
  const names = await readdir(new URL('..', import.meta.url), { recursive: true })
  // Those have a command of their own.
  return names.filter((name) => name.endsWith('.test.ts') && !/^(?:postgres|browser)\//.test(name))
}

it('a pull request runs every part there is', async () => {
  const job = await testsJob()
  const parts = partsIn(job)
  expect(parts).toEqual(parts.map((_part, i) => String(i + 1)))
  const run = stepsOf(job).find((step) => words(step.run).startsWith(COMMAND))
  expect(words(run?.run)).toBe(`${COMMAND} -- --config ${CONFIG} --shard=\${{ matrix.shard }}/${String(parts.length)}`)
  expect(words(job.name)).toBe(`tests \${{ matrix.shard }} of ${String(parts.length)}`)
  // Everything else is as it is without parts.
  expect(config).toEqual({ ...all, test: { ...all.test, sequence: { sequencer: ByLength } } })
})

it('every file is in exactly one part, and so is every one of a few', async () => {
  const files = await allFiles()
  expect(files).toEqual(expect.arrayContaining(LONGEST))
  const count = partsIn(await testsJob()).length
  for (const some of [files, files.toReversed(), files.slice(0, 7), files.slice(0, 1), []]) {
    const parts = deal(some, count)
    expect(parts).toHaveLength(count)
    expect(parts.flat().toSorted()).toEqual(some.toSorted())
  }
})

it('the longest are not together', async () => {
  const count = partsIn(await testsJob()).length
  const first = LONGEST.slice(0, count)
  for (const part of deal(await allFiles(), count)) expect(part.filter((name) => first.includes(name))).toHaveLength(1)
})

/**
 * Many tests load, start or read a file by a path that is put together while they run. Whatever picks tests by what they
 * import never sees those, and a change that broke one was green.
 */
it('nobody picks tests by what a change touches', async () => {
  const { scripts } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as {
    scripts: Record<string, string>
  }
  expect(scripts.test).toBe('vitest run')
  const texts = await Promise.all((await workflowNames()).map(textOf))
  for (const text of [...Object.values(scripts), ...texts]) expect(text).not.toMatch(/--changed\b|\bvitest related\b/)
})

it('every test belongs to a command that runs it', async () => {
  const root = new URL('../..', import.meta.url)
  const tracked = await Promise.all(
    ['api', 'web', 'shared', 'scripts', 'evals', 'db', 'tests'].map(async (folder) =>
      (await readdir(new URL(folder, root), { recursive: true }))
        .filter((name) => /\.(?:test|spec)\.[a-z]+$/.test(name) && !/(?:^|\/)(?:node_modules|dist)\//.test(name))
        .map((name) => `${folder}/${name}`),
    ),
  )
  const suites = (all.test?.projects ?? []).map((one) => (one as { test: { name: string } }).test.name)
  const places = [...suites, 'postgres', 'browser'].map((name) => `tests/${name}/`)
  const lost = tracked.flat().filter((name) => !name.endsWith('.test.ts') || !places.some((at) => name.startsWith(at)))
  expect(lost).toEqual([])
})
