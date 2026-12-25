import { chmod, readdir, readFile, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { expectNothingPrivate } from '../support/housekeeping'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { jobsOf, readWorkflow, runJob } from '../support/workflow'
import type { Asked } from '../support/workflow'

const SLOW = 90_000
const newFolder = temporaryFolders()
const { PATH = '', HOME = '' } = process.env
const connected = (name: string) => `the-secret-${name.toLowerCase()}`
const nothingSaved = () => ''

/** The workflow's own scripts, run here. */
describe('the clean-up workflow, when it runs', () => {
  let house: string

  beforeAll(async () => {
    house = await newFolder()
    await copyRepository(house, '')
  }, SLOW)

  const run = async (asked: Asked, path = PATH) => {
    const workflow = await readWorkflow('clean-up.yml')
    const [job = {}] = jobsOf(workflow)
    return runJob(workflow, job, asked, house, { PATH: path, HOME })
  }

  /** What it asks npm for. Nothing really runs. */
  async function askedOfNpm(asked: Asked): Promise<string[]> {
    const folder = await newFolder()
    const npm = join(folder, 'npm')
    await writeFile(npm, `#!/bin/sh\necho "$@" >> '${folder}/asked'\n`)
    await chmod(npm, 0o755)
    const { code, output } = await run(asked, `${folder}${delimiter}${PATH}`)
    expect(code, output).toBe(0)
    expect(output).not.toContain('the-secret-')
    const said = await readFile(join(folder, 'asked'), 'utf8').catch(() => '')
    return said.split('\n').filter((line) => line !== '')
  }

  it(
    'clears at night, and by hand only when that was chosen',
    async () => {
      const secret = connected
      const CLEAR = ['run clean -- --confirm']
      const LOOK = ['run clean']
      expect(await askedOfNpm({ event: 'schedule', secret })).toEqual(CLEAR)
      const [choice = ''] = await choices()
      const byHand = (chosen: string): Asked => ({ event: 'workflow_dispatch', inputs: { [choice]: chosen }, secret })
      expect(await askedOfNpm(byHand('show'))).toEqual(LOOK)
      expect(await askedOfNpm(byHand('clean'))).toEqual(CLEAR)
      // GitHub refuses any other choice, but nothing worse than looking may ever come of one.
      for (const odd of ['', 'wipe', '--wipe --app-name anvaya', '$(npm run clean -- --confirm)', '"; npm run x; "']) {
        const all = await askedOfNpm(byHand(odd)).catch(() => [])
        expect(all.filter((one) => one !== LOOK[0])).toEqual([])
      }
    },
    SLOW,
  )

  async function choices(): Promise<string[]> {
    const { on } = await readWorkflow('clean-up.yml')
    const { workflow_dispatch: byHand } = on as Record<string, { inputs?: object }>
    return Object.keys(byHand?.inputs ?? {})
  }

  it(
    'says it is not connected yet while nothing is saved, which is fine at night and a mistake by hand',
    async () => {
      const [choice = ''] = await choices()
      const before = await readdir(house)
      const byHand = (chosen: string): Asked => ({
        event: 'workflow_dispatch',
        inputs: { [choice]: chosen },
        secret: nothingSaved,
      })
      const runs: [Asked, number][] = [
        [{ event: 'schedule', secret: nothingSaved }, 0],
        [byHand('show'), 1],
        [byHand('clean'), 1],
      ]
      for (const [asked, expected] of runs) {
        const { code, output } = await run(asked)
        expect(output).toMatch(/not connected yet/i)
        expect(code, output).toBe(expected)
      }
      // It must not have cleaned a new, empty house instead.
      expect(await readdir(house)).toEqual(before)
    },
    SLOW,
  )

  it(
    'fails, and shows no setting, when what was saved is only half of it',
    async () => {
      for (const missing of ['APP_ENV', 'DATABASE', 'FILES']) {
        const secret = (name: string) => (name.includes(missing) ? '' : connected(name))
        const { code, output } = await run({ event: 'workflow_dispatch', inputs: {}, secret })
        expect(code, output).toBe(1)
        expect(output).not.toContain('the-secret-')
        const said = output.split('\n').filter((line) => !/^(?:>|npm )/.test(line))
        expectNothingPrivate(said.join('\n'), [house])
      }
    },
    SLOW,
  )
})
