import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { bringsNear } from '../support/far-away'
import { expectFitForAll, opensPlaces } from '../support/places'
import type { APlace } from '../support/places'

const SLOW = 240_000
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const { PATH = '', HOME = '' } = process.env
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
    const env = { PATH, HOME, ...place.settings, ...near, ...more } as Record<string, string>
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
      expect((await place.run(['testing', 'empty'])).code).toBe(0)
      expect(await place.left()).toEqual({ rows: 0, logins: 0, files: 0 })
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
