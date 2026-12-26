import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { NOT_FOUND, report, startAdmin, takeOrder } from '../support/safety'
import { inWords, removeMyTag, seeMyTag, setMyTag, tagSeen, takeOutTag } from '../support/tags'
import { realDatabase } from './support/database'
import { inLine } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'
import { endsAlone, stoppable } from './support/stopping'

/** SPEC 30.6, while two things happen to one tag at the same moment. */
const database = realDatabase()
const MOST_STEPS = 60
const UNCLE = { of: null, what: 'uncle' }
const NO_ANSWER: Result<unknown> = { ok: false, error: 'not_found' }

let outside: Outside
let port: ReturnType<typeof stoppable>
let arjun: Someone
let meera: Someone
let appa: Someone
let kavya: Someone
let circle: Circle
let admin: Someone['call']

beforeEach(async () => {
  await database().pool.query('truncate person, circle, admin_case, guess cascade')
  port = stoppable(database().port)
  outside = createOutside({ port })
  const server = outside.startServer()
  arjun = await newPerson(server, 'Arjun')
  meera = await newPerson(server, 'Meera')
  appa = await newPerson(server, 'Raman')
  kavya = await newPerson(server, 'Kavya')
  circle = must(await startAlone(meera.call, 'Raman family'))
  const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`
  for (const { id } of [arjun, appa, kavya]) await database().pool.query(add, [circle.id, id])
  const { id } = await newPerson(server, 'Lakshmi')
  admin = outside.startServer({ admins: [id] }).browser()
  must(await admin('signIn', { email: 'lakshmi@example.com', password: PASSWORD }))
  must(await startAdmin(admin))
})
/** Two that wait for each other are ended by Postgres, and that is reported here. */
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

const mine = async () => must(await seeMyTag(arjun.call, circle)).tag
const seen = () => tagSeen(kavya.call, circle, arjun.id)
async function says(words: string) {
  must(await setMyTag(arjun.call, circle, { words }))
  await outside.settle()
  return { kind: 'tag', id: (await mine())?.id ?? '' } as never
}

describe('words that go at the very moment when', () => {
  const GOES: Record<string, () => Promise<Result<unknown>>> = {
    'their author takes them away': () => removeMyTag(arjun.call, circle),
    'their author says whose they are': () => setMyTag(arjun.call, circle, UNCLE),
    'a core member takes them out': () => takeOutTag(meera.call, circle, arjun.id),
  }
  const BOTH = Object.keys(GOES).flatMap((way) => [true, false].map((isFirst) => [way, isFirst] as const))

  /** What was said of the words comes first, or after they went. */
  async function atOnce(way: string, isFirst: boolean, what: { id: string }, says: () => Promise<Result<unknown>>) {
    let answer: Result<unknown> | undefined
    const goes = async () => {
      const gone = (await GOES[way]?.()) ?? NO_ANSWER
      // A core member can't take out what an order has just closed: nobody reads it.
      if (gone.ok || (await seen()) !== null) must(gone)
    }
    const tells = async () => {
      answer = await says()
    }
    await inLine(database(), { table: 'tag', id: what.id }, ...(isFirst ? [tells, goes] : [goes, tells]))
    await outside.settle()
    if (!isFirst) expect(answer).toEqual(NOT_FOUND)
    else must(answer ?? NO_ANSWER)
  }

  it.each(BOTH)('%s are reported: that counts once they are said again, first: %s', async (way, isFirst) => {
    const tag = await says('Chotu')
    await atOnce(way, isFirst, tag, () => report(appa.call, tag, 'other'))
    must(await report(meera.call, await says('Chotu'), 'other'))
    await outside.settle()
    expect(await seen()).toBe(isFirst ? null : 'Chotu')
    await says('Chotu')
    expect(await seen()).toBe(isFirst ? null : 'Chotu')
  })

  it.each(BOTH)('%s an order comes: it stands once they are said again, first: %s', async (way, isFirst) => {
    const tag = await says('Chotu')
    await atOnce(way, isFirst, tag, () => takeOrder(admin, tag))
    await says('Chotu')
    expect(await seen()).toBe(isFirst ? null : 'Chotu')
  })
})

describe('two tags that somebody sets on two phones', () => {
  const FIRST = { words: 'Chotu' }
  const BEFORE: Record<string, () => Promise<unknown>> = {
    nothing: () => removeMyTag(arjun.call, circle),
    'other words': () => says('Our Chotu'),
    'whose they are': () => setMyTag(arjun.call, circle, { of: null, what: 'brother' }),
    'words that were reported and went': async () => {
      // Each time but the first, they have said so already.
      await report(appa.call, await says('Dada'), 'other')
      must(await removeMyTag(arjun.call, circle))
    },
  }
  const PAIRS = [
    [FIRST, UNCLE],
    [UNCLE, FIRST],
    [FIRST, { words: 'Dada' }],
    [UNCLE, { of: null, what: 'cousin' }],
  ] as const

  it.each(Object.keys(BEFORE))(
    'leave one of them, which everybody reads, after %s',
    async (before) => {
      for (const [one, other] of PAIRS) {
        for (let after = 1; ; after += 1) {
          if (after > MOST_STEPS) throw new Error('It never ends')
          await BEFORE[before]?.()
          await outside.settle()
          const { at, goOn, ends } = await port.stop(() => setMyTag(arjun.call, circle, one), {
            after,
            onlyHolding: true,
            onlyLocking: true,
          })
          if (at === null) {
            must(await ends)
            break
          }
          const second = setMyTag(arjun.call, circle, other)
          await endsAlone(database(), second)
          goOn()
          for (const answer of await Promise.all([ends, second])) must(answer)
          await outside.settle()
          const last = inWords(await mine())
          expect([one, other].map((tag) => ('words' in tag ? tag.words : tag.what))).toContain(last)
          expect(await seen(), `${last ?? ''} after: ${at}`).toBe(last)
        }
      }
    },
    240_000,
  )
})
