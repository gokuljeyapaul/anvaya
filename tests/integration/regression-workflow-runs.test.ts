import { chmod, readFile, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { temporaryFolders } from '../support/temporary'
import { inside, listIn, readWorkflow, runJob, stepsOf, words } from '../support/workflow'
import type { Asked, Went } from '../support/workflow'

const { PATH = '', HOME = '' } = process.env
const newFolder = temporaryFolders()
const jobs = async () => inside((await readWorkflow('full-regression.yml')).jobs)
const partsIn = async (file: string) => {
  const job = inside(inside((await readWorkflow(file)).jobs).tests)
  return listIn(inside(inside(job.strategy).matrix).shard).map(words)
}
const commandsOf = async (name: string) =>
  stepsOf(inside((await jobs())[name]))
    .map(({ run }) => words(run))
    .filter((run) => run !== '' && !run.startsWith('npm ci'))

/** Runs one job with an npm that only says this. */
async function runs(name: string, asked: Partial<Asked>, says = '', code = 0) {
  const folder = await newFolder()
  await writeFile(join(folder, 'said.txt'), says)
  await writeFile(join(folder, 'npm'), `#!/bin/bash\necho "$@" >> asked.txt\ncat said.txt\nexit ${String(code)}\n`)
  await chmod(join(folder, 'npm'), 0o755)
  const workflow = await readWorkflow('full-regression.yml')
  const job = inside(inside(workflow.jobs)[name])
  const all: Asked = { event: 'schedule', secret: () => '', temp: folder, ...asked }
  const ran = runJob(workflow, job, all, folder, { PATH: folder + delimiter + PATH, HOME, RUNNER_TEMP: folder })
  return { ...ran, asked: await readFile(join(folder, 'asked.txt'), 'utf8').catch(() => '') }
}

/** As Vitest writes it for a machine that shows colours. */
const said = (tests: string) =>
  `\u001b[2m Test Files \u001b[22m \u001b[1m\u001b[32m127 passed\u001b[39m\u001b[22m (127)\n\u001b[2m      Tests \u001b[22m ${tests}\n`
const passed = (count: number) => `\u001b[1m\u001b[32m${String(count)} passed\u001b[39m\u001b[22m (1883)`

describe('the full regression, when it runs', () => {
  it('runs all that somebody runs before a push, and the tests in as many parts as a pull request', async () => {
    const { scripts } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as {
      scripts: Record<string, string>
    }
    const others = (scripts.verify ?? '').split(' && ').filter((command) => command !== 'npm test')
    expect(others.length).toBeGreaterThan(3)
    expect(await commandsOf('checks')).toEqual(others)
    // Some of them film, with what the machine that films gets first.
    const [film = {}] = Object.values(inside((await readWorkflow('play.yml')).jobs)).map(inside)
    const gets = stepsOf(film)
      .map(({ run }) => words(run))
      .filter((run) => run.includes('apt-get'))
    expect(gets.join()).toContain('ffmpeg')
    expect(await commandsOf('browser')).toEqual([...gets, 'npm run test:browser'])

    const parts = await partsIn('full-regression.yml')
    expect(parts).toEqual(await partsIn('pull-request.yml'))
    for (const shard of parts) {
      const { asked } = await runs('tests', { matrix: { shard } }, said(passed(5)))
      expect(asked).toBe(`test -- --config tests/in-parts.config.ts --shard=${shard}/${String(parts.length)}\n`)
    }
  })

  it('says how many went well in each part, and is red when one did not', async () => {
    const some = await runs('tests', { matrix: { shard: '3' } }, said(passed(1877) + ' | 6 todo'))
    expect([some.code, some.outputs]).toEqual([
      0,
      { 'tests-1': '', 'tests-2': '', 'tests-3': '1877', 'tests-4': '', 'tests-5': '' },
    ])
    expect((await runs('tests', { matrix: { shard: '3' } }, said(`1 failed | ${passed(9)}`), 1)).code).not.toBe(0)
  })

  const WELL: Record<string, Went> = {
    tests: {
      result: 'success',
      outputs: { 'tests-1': '1324', 'tests-2': '1427', 'tests-3': '1883', 'tests-4': '1868', 'tests-5': '1200' },
    },
    checks: { result: 'success' },
    browser: { result: 'success' },
  }

  it('tells Release the sum of all parts, from the job it always asked', async () => {
    const { on } = await readWorkflow('full-regression.yml')
    const told = inside(inside(inside(inside(on).workflow_call).outputs).tests)
    expect(told.value).toBe('${{ jobs.regression.outputs.tests }}')
    const { ran, code, outputs } = await runs('regression', { needs: WELL })
    expect([ran, code, outputs]).toEqual([true, 0, { tests: '7702' }])
  })

  it.each<[string, Record<string, Went>]>([
    ...Object.entries(WELL).flatMap(([name, well]) =>
      (['failure', 'cancelled', 'skipped'] as const).map((result): [string, Record<string, Went>] => [
        `${name}: ${result}`,
        { ...WELL, [name]: { ...well, result } },
      ]),
    ),
    ...['', '0', 'some'].flatMap((count) =>
      ['1', '2', '3', '4', '5'].map((part): [string, Record<string, Went>] => [
        `part ${part} went well, but said "${count}"`,
        { ...WELL, tests: { result: 'success', outputs: { ...WELL.tests?.outputs, [`tests-${part}`]: count } } },
      ]),
    ),
  ])('is red, and tells no number, when something is missing: %s', async (_what, needs) => {
    const { ran, code, outputs } = await runs('regression', { needs })
    expect([ran, code === 0, outputs]).toEqual([true, false, { tests: '' }])
  })

  it('waits for everything it answers for, however that went', async () => {
    const { regression, tests, checks, browser } = await jobs()
    expect(listIn(inside(regression).needs)).toEqual(['tests', 'checks', 'browser'])
    expect(inside(regression).if).toBe('always()')
    // One part that fails must not stop the others, or nobody learns what else is wrong.
    expect(inside(inside(tests).strategy)['fail-fast']).toBe('false')
    for (const job of [tests, checks, browser]) expect(Number(inside(job)['timeout-minutes'])).toBe(15)
  })
})
