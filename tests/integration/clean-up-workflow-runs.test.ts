import { chmod, readdir, readFile, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { clean } from '../../api/src/clean'
import { createTestDatabase } from '../support/database'
import { LIVE_SECRETS } from '../support/live'
import { startsPoolers } from '../support/pooler'
import type { Settings } from '../support/providers'
import { createStandInR2 } from '../support/r2'
import { createStandInResend } from '../support/resend'
import { createStandInSarvam } from '../support/sarvam'
import { createStandInSupabase } from '../support/supabase'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { envOf, jobsOf, readWorkflow, runJob, stepsOf } from '../support/workflow'
import type { Asked } from '../support/workflow'
import { outsideWith } from '../support/worker'

const SLOW = 90_000
const newFolder = temporaryFolders()
const { PATH = '', HOME = '' } = process.env
const connected = (name: string) => `the-secret-${name.toLowerCase()}`
const NEEDED = [
  'DATABASE_URL',
  'DATABASE_CA',
  'R2_ENDPOINT',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
]
const startPooler = startsPoolers()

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

  /** What it asks npm for, too. Nothing really runs. */
  async function watched(asked: Asked, npmCode = 0) {
    const folder = await newFolder()
    const npm = join(folder, 'npm')
    await writeFile(npm, `#!/bin/sh\necho "$@" >> '${folder}/asked'\nexit ${String(npmCode)}\n`)
    await chmod(npm, 0o755)
    const done = await run(asked, `${folder}${delimiter}${PATH}`)
    const said = await readFile(join(folder, 'asked'), 'utf8').catch(() => '')
    return { ...done, npm: said.split('\n').filter((line) => line !== '') }
  }
  async function askedOfNpm(asked: Asked): Promise<string[]> {
    const { code, output, npm } = await watched(asked)
    expect(code, output).toBe(0)
    expect(output).not.toContain('the-secret-')
    return npm
  }

  it(
    'clears at night, and by hand only when that was chosen',
    async () => {
      const secret = connected
      const CLEAR = ['run clean -- --confirm']
      const LOOK = ['run clean']
      expect(await askedOfNpm({ event: 'schedule', secret })).toEqual(CLEAR)
      const choice = 'what'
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

  it(
    'passes on how many lost files somebody is sure of, and nothing else they may have typed there',
    async () => {
      const lost = (what: string, number: string): Asked => ({
        event: 'workflow_dispatch',
        inputs: { what, lost: number },
        secret: connected,
      })
      expect(await askedOfNpm(lost('clean', '34'))).toEqual(['run clean -- --confirm --lost 34'])
      expect(await askedOfNpm(lost('clean', ''))).toEqual(['run clean -- --confirm'])
      expect(await askedOfNpm(lost('show', '34'))).toEqual(['run clean'])
      const odd = ['--wipe --app-name anvaya', '3 --wipe', '-1', '$(npm run wipe)', '"; npm run x; "', '*', '1\n--wipe']
      for (const number of odd) {
        const { npm, code } = await watched(lost('clean', number))
        expect(code, number).not.toBe(0)
        expect(npm, number).toEqual([])
      }
    },
    SLOW,
  )

  it(
    'says which settings are missing and touches nothing, which is fine at night and a mistake by hand',
    async () => {
      const choice = 'what'
      const before = await readdir(house)
      for (const missing of [NEEDED, ...NEEDED.map((one) => [one])]) {
        const secret = (name: string) => (missing.includes(name) ? '' : connected(name))
        const runs: [Asked, number][] = [
          [{ event: 'schedule', secret }, 0],
          [{ event: 'workflow_dispatch', inputs: { [choice]: 'show' }, secret }, 1],
          [{ event: 'workflow_dispatch', inputs: { [choice]: 'clean' }, secret }, 1],
        ]
        for (const [asked, expected] of runs) {
          const { code, output, npm } = await watched(asked)
          expect(code, output).toBe(expected)
          expect(NEEDED.filter((name) => new RegExp(`\\b${name}\\b`).test(output))).toEqual(missing)
          expect(output).not.toContain('the-secret-')
          expect(npm).toEqual([])
        }
      }
      // It must not have cleaned a new, empty house instead.
      expect(await readdir(house)).toEqual(before)
    },
    SLOW,
  )

  it('ends as the clean-up itself did', async () => {
    expect((await watched({ event: 'schedule', secret: connected }, 1)).code).not.toBe(0)
  })

  it('is told enough to reach the real database, files and logins, and nobody else', async () => {
    const pooler = await startPooler(await createTestDatabase())
    const [r2, supabase, strays] = [createStandInR2(), createStandInSupabase(), [] as string[]]
    const [sarvam, resend] = [createStandInSarvam(), createStandInResend()]
    vi.stubGlobal('fetch', outsideWith({ r2, supabase, sarvam, resend }, strays))
    const saved: Record<string, string> = {
      ...LIVE_SECRETS,
      DATABASE_URL: pooler.url(),
      DATABASE_CA: pooler.certificate,
    }
    const workflow = await readWorkflow('clean-up.yml')
    const [job = {}] = jobsOf(workflow)
    const asked: Asked = { event: 'schedule', secret: (name) => saved[name] ?? '' }
    const settings = Object.assign({}, ...[workflow, job, ...stepsOf(job)].map((one) => envOf(one, asked))) as Settings
    expect(settings.R2_BUCKET).toBe('anvaya')

    const said: string[] = []
    expect(await clean(settings, ['--confirm'], (text) => said.push(text)), said.join('\n')).toBe(0)
    expect(said.join('\n')).toContain('Cleared')
    expect(r2.steps).toContain('list')
    expect(pooler.queries.length).toBeGreaterThan(0)
    expect(strays).toEqual([])
    vi.unstubAllGlobals()
  }, 60_000)
})
