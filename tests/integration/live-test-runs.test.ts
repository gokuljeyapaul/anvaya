import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { bringsNear } from '../support/far-away'
import { expectFitForAll, opensPlaces } from '../support/places'
import type { APlace } from '../support/places'
import { temporaryFolders } from '../support/temporary'

const SLOW = 240_000
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const { PATH = '', HOME = '' } = process.env
const newFolder = temporaryFolders()
const open = opensPlaces()
const bringNear = bringsNear()

/** The backend and the journeys as programs of their own, against made-up services. */
describe('a live test', () => {
  let place: APlace
  let near: Record<string, string>
  const running = new Set<ReturnType<typeof spawn>>()

  beforeAll(async () => {
    place = await open(new PGlite())
    near = await bringNear(place)
    expect((await place.run(['testing', 'set-up'])).code).toBe(0)
  }, SLOW)
  afterAll(() => {
    for (const child of running) child.kill('SIGKILL')
  })

  function live(only: string, more: Record<string, string> = {}) {
    const env = { PATH, HOME, GITHUB_RUN_ID: 'one', ...place.settings, ...near, ...more } as Record<string, string>
    const child = spawn(process.execPath, ['scripts/live-test.js', '-t', only], { cwd: ROOT, env })
    running.add(child)
    let said = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text: Buffer) => (said += text.toString()))
    const ended = new Promise<number | null>((resolve) =>
      child.once('close', (code) => {
        running.delete(child)
        resolve(code)
      }),
    )
    return { child, ended, said: () => said }
  }

  it(
    'goes through a journey on real services, and says little',
    async () => {
      const { ended, said } = live('Files of every kind')
      expect(await ended, said()).toBe(0)
      expect(said()).toMatch(/Files of every kind/)
      expect(said()).toMatch(/1 went well, 0 did not/)
      expectFitForAll(said())
      expect(place.supabase.asked.filter((one) => one === 'POST /admin/users').length).toBeGreaterThan(3)
      expect(place.r2.steps).toContain('put')
      // Everybody closed their account by themselves. The rest is for the next step.
      expect(place.supabase.logins).toEqual([])
      expect((await place.run(['testing', 'empty'])).code).toBe(0)
      expect(await place.left()).toEqual({ rows: 0, logins: 0, files: 0 })
    },
    SLOW,
  )

  it(
    'leaves things when it is stopped halfway, and the next step takes them away',
    async () => {
      const { child, ended, said } = live('Files of every kind')
      await vi.waitFor(
        () => {
          expect(place.supabase.logins.length, said()).toBeGreaterThan(3)
        },
        { timeout: 120_000, interval: 50 },
      )
      child.kill('SIGTERM')
      expect(await ended).not.toBe(0)
      expect((await place.left()).logins).toBeGreaterThan(0)
      expectFitForAll(said())
      // Its backend went with it, or it would go on making things.
      await vi.waitFor(() => {
        expect(place.pooler.open()).toBe(0)
      })
      // Whoever reads this knows what wasn't tried, and so does the next live test.
      expect(said()).toMatch(/^LEFT {3}Files of every kind/m)
      expect(said()).toContain('The next live test begins with those.')
      expect((await place.run(['testing', 'empty'])).code).toBe(0)
      expect(await place.left()).toEqual({ rows: 0, logins: 0, files: 0 })
      expect((await place.run(['testing', 'begin-with'])).said).toMatch(/^Files of every kind.*$/)
      expect((await place.run(['testing', 'set-up'], { RUN: 'the next' })).code).toBe(0)
      expect((await place.run(['testing', 'empty'], { RUN: 'the next' })).code).toBe(0)
    },
    SLOW,
  )

  it(
    'begins with what the one before had no time for',
    async () => {
      // In memory, as the live test runs them, but one after the other.
      const begun = async (JOURNEYS_FIRST: string) => {
        const file = join(await newFolder(), 'journeys.json')
        const options = [
          '--project',
          'journeys',
          '--sequence.concurrent',
          '--maxConcurrency=1',
          '--reporter=json',
          `--outputFile=${file}`,
        ]
        const words = ['node_modules/vitest/vitest.mjs', 'run', ...options, '-t', 'opens a circle|closes her account']
        const child = spawn(process.execPath, words, { cwd: ROOT, env: { PATH, HOME, JOURNEYS_FIRST } })
        running.add(child)
        await new Promise((resolve) => child.once('close', resolve))
        running.delete(child)
        const { testResults } = JSON.parse(await readFile(file, 'utf8')) as {
          testResults: { assertionResults: { title: string; status: string; startTime: number }[] }[]
        }
        return testResults
          .flatMap(({ assertionResults }) => assertionResults)
          .filter(({ status }) => status === 'passed')
          .toSorted((one, other) => one.startTime - other.startTime)
          .map(({ title }) => title.slice(0, 12))
      }
      expect(await begun('Something else')).toEqual(['Arjun opens ', 'Meera closes'])
      expect(await begun('nobody knows this\nMeera closes her account (11.3, 19.6)')).toEqual([
        'Meera closes',
        'Arjun opens ',
      ])
    },
    SLOW,
  )

  it(
    'starts nothing anywhere but in the testing place',
    async () => {
      for (const [name, value] of [
        ['PLACE', 'production'],
        ['R2_BUCKET', 'anvaya'],
        ['AI', 'sarvam'],
        ['SARVAM_API_KEY', 'made-up'],
      ] as const) {
        const queries = place.pooler.queries.length
        const { ended, said } = live('Files of every kind', { [name]: value })
        expect(await ended).toBe(1)
        expect(said()).toContain(name)
        expect(place.pooler.queries.length).toBe(queries)
      }
    },
    SLOW,
  )
})
