import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { FAMILIES, PHRASE } from '../support/places'
import { temporaryFolders } from '../support/temporary'
import { readWorkflow, runWorkflow } from '../support/workflow'
import type { Asked } from '../support/workflow'

const SLOW = 90_000
const { PATH = '', HOME = '' } = process.env
const NEEDED = [
  'DATABASE_URL',
  'DATABASE_CA',
  'R2_ENDPOINT',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
]
const byHand = 'workflow_dispatch'
const SET_UP = 'run place -- testing set-up'
const SHOW = 'run place -- testing show'
const EMPTY = 'run place -- testing empty'
const JOURNEYS = 'run test:live'

/** The workflows' own scripts, run here. Nothing they ask npm for really runs. */
describe('the workflows of the testing place, when they run', () => {
  const newFolder = temporaryFolders()
  let house: string
  let tools: string

  beforeAll(async () => {
    ;[house, tools] = [await newFolder(), await newFolder()]
    await mkdir(join(house, 'scripts'))
    const npm = `#!/bin/sh
echo "$@" >> '${tools}/asked'
env >> '${tools}/env'
case "$*" in *"$(cat '${tools}/fails')"*) exit 1;; esac
`
    await writeFile(join(tools, 'npm'), npm)
    await chmod(join(tools, 'npm'), 0o755)
  })

  interface How extends Partial<Asked> {
    fails?: string
    place?: string
  }
  async function run(file: string, { fails = 'nothing at all', place = '', ...asked }: How = {}) {
    await writeFile(join(tools, 'fails'), fails)
    for (const name of ['asked', 'env']) await rm(join(tools, name), { force: true })
    const jobs = runWorkflow(
      await readWorkflow(file),
      {
        event: byHand,
        secret: (name) => `the-secret-${name.toLowerCase()}`,
        variable: (name) => (name === 'PLACE' ? place : ''),
        ...asked,
      },
      house,
      { PATH: `${tools}${delimiter}${PATH}`, HOME },
    )
    const read = (name: string) => readFile(join(tools, name), 'utf8').catch(() => '')
    const output = Object.values(jobs)
      .map((job) => job.output)
      .join('')
    expect(output).not.toContain('the-secret-')
    const npm = (await read('asked')).split('\n').filter((line) => line !== '')
    return { jobs, npm, output, env: await read('env'), failed: Object.values(jobs).some(({ code }) => code !== 0) }
  }

  describe('Live test', () => {
    it(
      'sets up, goes through the journeys, and leaves nothing',
      async () => {
        const { npm, env, failed, output } = await run('live-test.yml')
        expect(failed, output).toBe(false)
        expect(npm).toEqual([SET_UP, JOURNEYS, SHOW, EMPTY])
        expect(env).toMatch(/^R2_BUCKET=anvaya-staging$/m)
        expect(env).toMatch(/^PLACE=testing$/m)
        // Nothing here can cost a rupee, or write to anybody.
        expect(env).toMatch(/^AI=rehearsal$/m)
        expect(env).toMatch(/^EMAIL=off$/m)
        expect(env).not.toMatch(/SARVAM|RESEND|OLLAMA|^(?:AI_\w+|HELPER|SAFETY)=/m)
      },
      SLOW,
    )

    it.each([SET_UP, JOURNEYS])(
      'empties it also when this failed: %s',
      async (fails) => {
        const { npm, failed } = await run('live-test.yml', { fails })
        expect(failed).toBe(true)
        expect(npm.slice(-2)).toEqual([SHOW, EMPTY])
        expect(npm.includes(JOURNEYS)).toBe(fails === JOURNEYS)
      },
      SLOW,
    )

    it(
      'is red when something could not be emptied',
      async () => {
        expect((await run('live-test.yml', { fails: EMPTY })).failed).toBe(true)
      },
      SLOW,
    )
  })

  describe('Empty the test place', () => {
    const choose = (what: string): How => ({ inputs: { what } })

    it(
      'only shows, unless somebody chose to empty it. At night it empties',
      async () => {
        expect((await run('empty-test-place.yml', choose('show'))).npm).toEqual([SHOW])
        expect((await run('empty-test-place.yml', choose('empty'))).npm).toEqual([SHOW, EMPTY])
        expect((await run('empty-test-place.yml', { event: 'schedule' })).npm).toEqual([SHOW, EMPTY])
        for (const odd of ['', 'EMPTY', '$(npm run x)', '"; npm run x; "']) {
          expect((await run('empty-test-place.yml', choose(odd))).npm).toEqual([SHOW])
        }
      },
      SLOW,
    )

    it(
      'empties nothing that it may not even look at',
      async () => {
        const { npm, failed } = await run('empty-test-place.yml', { ...choose('empty'), fails: SHOW })
        expect(failed).toBe(true)
        expect(npm).toEqual([SHOW])
      },
      SLOW,
    )

    it(
      'wakes nobody at night before there is a testing place',
      async () => {
        const secret = () => ''
        const night = await run('empty-test-place.yml', { event: 'schedule', secret })
        expect([night.failed, night.npm]).toEqual([false, []])
        expect((await run('empty-test-place.yml', { ...choose('show'), secret })).failed).toBe(true)
      },
      SLOW,
    )
  })

  it.each(['live-test.yml', 'empty-test-place.yml'])(
    '%s asks for nothing in the wrong environment',
    async (file) => {
      for (const place of ['production', 'Testing']) {
        const { npm, failed, output } = await run(file, { place, inputs: { what: 'empty' } })
        expect(failed).toBe(true)
        expect(npm).toEqual([])
        expect(output).toContain('PLACE')
      }
      for (const missing of NEEDED) {
        const secret = (name: string) => (name === missing ? '' : `the-secret-${name.toLowerCase()}`)
        const { npm, failed, output } = await run(file, { secret, inputs: { what: 'empty' } })
        expect(failed).toBe(true)
        expect(npm).toEqual([])
        expect(output).toContain(`Not saved in the environment called staging: ${missing}`)
      }
    },
    SLOW,
  )

  describe('Start fresh', () => {
    const LOOK = 'run place -- live show'
    const CLEAR = 'run place -- live empty'
    const start = (what: string, phrase: string, more: How = {}) =>
      run('start-fresh.yml', { place: '', inputs: { what, phrase }, ...more })

    it(
      'shows first, and empties only for exactly the right words',
      async () => {
        expect((await start('show', '')).npm).toEqual([LOOK])
        expect((await start('show', PHRASE)).npm).toEqual([LOOK])
        const { npm, env, failed, output } = await start('empty', PHRASE)
        expect(failed, output).toBe(false)
        expect(npm).toEqual([LOOK, CLEAR])
        expect(env).toMatch(/^R2_BUCKET=anvaya$/m)
        for (const wrong of ['', 'yes', FAMILIES, `${PHRASE} `, PHRASE.toUpperCase(), '$(echo x)', '" || true; "']) {
          const refused = await start('empty', wrong)
          expect(refused.failed, wrong).toBe(true)
          expect(refused.npm, wrong).not.toContain(CLEAR)
        }
      },
      SLOW,
    )

    it(
      'goes no further when it could not look, or the environment is the one for testing',
      async () => {
        expect((await start('empty', PHRASE, { fails: LOOK })).npm).toEqual([LOOK])
        expect((await start('empty', PHRASE, { place: 'testing' })).npm).toEqual([])
      },
      SLOW,
    )
  })

  it(
    'Families are here is said once, in exactly these words',
    async () => {
      const say = (phrase: string) => run('families-are-here.yml', { place: '', inputs: { phrase } })
      expect((await say(FAMILIES)).npm).toEqual(['run place -- live families'])
      for (const wrong of ['', 'yes', PHRASE]) {
        const { npm, failed } = await say(wrong)
        expect([npm, failed]).toEqual([[], true])
      }
    },
    SLOW,
  )
})
