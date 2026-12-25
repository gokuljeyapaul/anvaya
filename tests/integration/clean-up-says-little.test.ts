import { beforeEach, describe, expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { aFamily } from '../support/family'
import {
  asPrinted,
  clearedIn,
  clearsAll,
  daysPass,
  everything,
  expectNothingPrivate,
  KINDS,
  SHOW,
  tablesInUse,
  wordsIn,
} from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { uploads } from '../support/media'
import type { CleanUp } from '../support/housekeeping'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const PASSWORD = 'a-database-password'
/** What Postgres and storage really put in their errors, all at once. */
function talkative(ids: string[]): Error {
  const said = `connect ECONNREFUSED postgres://anvaya:${PASSWORD}@db.anvaya.example:5432/postgres while reading ${ids.join(' ')}`
  const inner = Object.assign(new Error(`${said} (email)=(appa@example.com) https://key:${PASSWORD}@files.example`), {
    detail: `Key (name)=(Raman) ${said}`,
    query: `delete from media where path = 'raman/tooth'`,
    parameters: ids,
  })
  const error = new Error(said, { cause: inner })
  return Object.assign(error, { code: '57P01', hostname: 'db.anvaya.example', address: '10.1.2.3' })
}

describe('what a clean-up says', () => {
  let world: World
  let secrets: string[]

  beforeEach(async () => {
    world = await createWorld()
    const { arjun } = await aFamily(world)
    await uploads(world, arjun, jpeg(), { contentType: 'image/jpeg' })
    await world.files.lose('raman/tooth')
    await daysPass(world, 2)
    secrets = [PASSWORD, 'anvaya.example', '10.1.2.3', 'example.com', ...(await wordsIn(world)), ...world.files.stored]
  })

  /** All that came out of one run: its report, its error, and what it noted for us. */
  async function saidBy(input: CleanUp): Promise<{ shown: string; failed: boolean }> {
    world.problems.length = 0
    const outcome = await world.cleanUp(input).catch((error: unknown) => ({ error }))
    const shown = [outcome, ...world.problems, ...world.problems.map(String), JSON.stringify(outcome)]
    return { shown: shown.map(asPrinted).join('\n'), failed: 'error' in outcome || world.problems.length > 0 }
  }

  it('is only kinds and numbers', async () => {
    for (const input of [SHOW, { confirm: true, lost: 1 }]) {
      const report = await world.cleanUp(input)
      expect(Object.keys(report).toSorted()).toEqual(['lines', 'missingFiles'])
      for (const { kind, count, bytes, ...more } of report.lines) {
        expect(KINDS).toContain(kind)
        for (const number of [count, bytes]) expect(Number.isSafeInteger(number)).toBe(true)
        expect(more).toEqual({})
      }
    }
    expect(world.problems).toEqual([])
  })

  it.each([SHOW, { confirm: true, lost: 1 }])(
    'names nothing when the database fails, at any moment: %o',
    async (input) => {
      let failed = true
      let moment = 0
      for (; failed; moment += 1) {
        failed = false
        let left = moment
        world.beforeQuery = () => {
          left -= 1
          if (left !== -1) return
          failed = true
          throw talkative(secrets)
        }
        const said = await saidBy(input)
        expectNothingPrivate(said.shown, secrets)
        expect(said.failed, `somebody hears that query ${String(moment)} failed`).toBe(failed)
        expect(moment).toBeLessThan(200)
      }
      expect(moment).toBeGreaterThan(3)
    },
    60_000,
  )

  it.each(['afterListing', 'beforeRemoving', 'unlisted', 'stuck'] as const)(
    'names nothing when storage fails: %s',
    async (how) => {
      const breaks = () => Promise.reject(talkative(secrets))
      if (how === 'afterListing' || how === 'beforeRemoving') world.files[how] = breaks
      else world.files[how] = true
      const { shown, failed } = await saidBy({ confirm: true, lost: 1 })
      expect(failed).toBe(true)
      expectNothingPrivate(shown, secrets)
    },
  )

  it('still clears what it can when the files cannot be listed', async () => {
    world.files.unlisted = true
    await world.cleanUp().catch(() => null)
    world.files.unlisted = false
    await clearsAll(world)
    expect([...world.files.stored]).not.toContain('raman/tooth')
    expect(clearedIn(await world.cleanUp(SHOW))).toEqual([])
  })

  it('leaves a record of kinds, numbers and when, and nothing else', async () => {
    const before = await everything(world)
    const started = Date.now()
    const { lines } = await clearsAll(world)
    const after = await everything(world)

    const fresh = await createWorld()
    await fresh.cleanUp()
    // In an empty house, whatever a run leaves is its record, and which bucket belongs to this database.
    expect(await tablesInUse(fresh)).toEqual(['clean_up', 'storage_pair'])
    const table = 'clean_up'
    expect(before[table]).toEqual([])
    const records = after[table] ?? []
    expect(records.length).toBeGreaterThan(0)
    expectNothingPrivate(records.join('\n').replaceAll(/"id": ?"[\da-f-]{36}",? ?/g, ''), secrets)

    const words: string[] = []
    const numbers: number[] = []
    JSON.stringify(
      records.map((row) => JSON.parse(row) as unknown),
      (key, value: unknown) => {
        if (key !== 'id' && typeof value === 'string') words.push(value)
        if (typeof value === 'number') numbers.push(value)
        return value
      },
    )
    const isTime = (word: string) => /^\d{4}-/.test(word) && Date.parse(word) >= started - 60_000
    expect(words.filter((word) => !isTime(word) && !KINDS.some((kind) => kind === word))).toEqual([])
    expect(words.some(isTime)).toBe(true)
    for (const { count, bytes } of lines) expect(numbers).toEqual(expect.arrayContaining([count, bytes]))
  })

  it('is kept nowhere when it only looked', async () => {
    await newPerson(world, 'Kavya')
    const before = await everything(world)
    await world.cleanUp(SHOW)
    expect(await everything(world)).toEqual(before)
  })
})
