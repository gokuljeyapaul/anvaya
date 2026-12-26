import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { createChild, letsIn, NOT_FOUND, removeChild } from '../support/children'
import { newPerson, PASSWORD, removeMember, setRole, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { asks, handOver } from '../support/gatherings'
import { sendLetter } from '../support/letters'
import { must } from '../support/people'
import { changePost, createPost, seePost, writes } from '../support/timelines'
import { realDatabase } from './support/database'
import { inLine, whileClosing } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
let outside: Outside
let arjun: Someone
let meera: Someone
/** The profile belongs to the family, and everything goes to the cousins. */
let family: Circle
let cousins: Circle
let childId: string
let postId: string

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
  const server = outside.startServer()
  meera = await newPerson(server, 'Meera')
  family = must(await startAlone(meera.call, 'Raman family'))
  cousins = must(await startAlone(meera.call, 'Cousins'))
  arjun = await newPerson(server, 'Arjun')
  const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`
  for (const { id } of [family, cousins]) await database().pool.query(add, [id, arjun.id])
  childId = must(await createChild(meera.call, family)).id
  await letsIn(meera.call, childId, cousins)
  postId = await writes(meera.call, 'Rain', [cousins])
})
/** Two that wait for each other are ended by Postgres, and that is reported here. */
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})
const rowsOf = async (table: string) =>
  (await database().pool.query<{ row: string }>(`select to_jsonb(one)::text as row from ${table} one`)).rows

const WAYS: Record<string, () => Promise<Result<unknown>>> = {
  posting: () => createPost(meera.call, { text: 'Look', circleIds: [cousins.id], forChildId: childId }),
  sending: () => sendLetter(meera.call, cousins, { to: 'everyone', text: 'Look', forChildId: childId }),
  changing: () => changePost(meera.call, postId, { text: 'Look', forChildId: childId }),
}
const ENDS: Record<string, () => Promise<Result<unknown>>> = {
  'the profile is removed': () => removeChild(meera.call, childId),
  'its circle closes': () => closeCircle(meera.call, family, family.name, { password: PASSWORD }),
}
/** What says "Look". */
const looks = async () =>
  [...(await rowsOf('post')), ...(await rowsOf('letter'))].filter(({ row }) => row.includes('Look'))

describe('something for a child, at the same moment', () => {
  const cases = Object.keys(WAYS).flatMap((way) =>
    Object.keys(ENDS).flatMap((end) => [true, false].map((isFirst) => ({ way, end, isFirst }))),
  )
  it.each(cases)('$way as $end (first: $isFirst): it is there without the child, or not at all', async (one) => {
    const answers: (Result<unknown> | undefined)[] = []
    const makes = async () => answers.push(await WAYS[one.way]?.())
    const ends = async () => must((await ENDS[one.end]?.()) ?? { ok: false, error: 'offline' })
    await inLine(database(), { table: 'child', id: childId }, ...(one.isFirst ? [makes, ends] : [ends, makes]))
    expect(answers).toMatchObject([one.isFirst ? { ok: true } : NOT_FOUND])
    expect(await looks()).toHaveLength(one.isFirst ? 1 : 0)
    expect(await rowsOf('child')).toEqual([])
    const left = JSON.stringify([await rowsOf('post'), await rowsOf('letter')])
    for (const theirs of [childId, 'Kuttima']) expect(left).not.toContain(theirs)
  })

  const INSIDE: Record<string, () => Promise<Result<unknown>>> = {
    posting: () => createPost(meera.call, { text: 'Look', circleIds: [family.id], forChildId: childId }),
    sending: () => sendLetter(meera.call, family, { to: 'everyone', text: 'Look', forChildId: childId }),
  }
  const LEAVES: Record<string, () => Promise<Result<unknown>>> = {
    'is taken out': () => removeMember(arjun.call, family, meera.id),
    'becomes an ordinary member': () => setRole(arjun.call, family, meera.id, 'member'),
  }
  const goings = Object.keys(INSIDE).flatMap((way) =>
    Object.keys(LEAVES).flatMap((how) => [true, false].map((isFirst) => ({ way, how, isFirst }))),
  )
  it.each(goings)('$way in the family as she $how (first: $isFirst): one waits for the other', async (one) => {
    const answers: (Result<unknown> | undefined)[] = []
    const makes = async () => answers.push(await INSIDE[one.way]?.())
    const goes = async () => must((await LEAVES[one.how]?.()) ?? { ok: false, error: 'offline' })
    const place = { table: 'circle_member', id: meera.id, column: 'person_id' } as const
    await inLine(database(), place, ...(one.isFirst ? [makes, goes] : [goes, makes]))
    expect(answers).toMatchObject([one.isFirst ? { ok: true } : NOT_FOUND])
    expect(await looks()).toHaveLength(one.isFirst ? 1 : 0)
    expect(await rowsOf('child')).toEqual([])
  })

  it.each(Object.keys(WAYS))('%s as the account closes is refused, and nothing is left of it', async (way) => {
    let isMade = true
    await whileClosing(
      database(),
      meera.id,
      async () => must(await closeAccount(meera.call, { password: PASSWORD })),
      async () => (isMade = (await WAYS[way]?.())?.ok ?? true),
    )
    expect(isMade).toBe(false)
    for (const table of ['post', 'letter', 'child']) expect(await rowsOf(table), table).toEqual([])
  })

  it.each([true, false])('the profile is removed as its circle closes, letters and all, first: %s', async (isFirst) => {
    must(await sendLetter(meera.call, family, { to: 'everyone', text: 'Look', forChildId: childId }))
    const { rows } = await database().pool.query<{ id: string }>('select id from letter')
    const removes = async () => {
      const removed = await removeChild(meera.call, childId)
      // Once the circle has closed there is nothing left to remove.
      if (!removed.ok) expect(removed).toEqual(NOT_FOUND)
    }
    const closes = async () => must(await closeCircle(meera.call, family, family.name, { password: PASSWORD }))
    const order = isFirst ? [removes, closes] : [closes, removes]
    await inLine(database(), { table: 'letter', id: rows[0]?.id ?? '' }, ...order)
    for (const table of ['letter', 'child']) expect(await rowsOf(table), table).toEqual([])
  })

  it.each([true, false])('correcting a post that is theirs already as the profile goes, first: %s', async (isFirst) => {
    must(await changePost(meera.call, postId, { forChildId: childId }))
    const answers: (Result<unknown> | undefined)[] = []
    const changes = async () => answers.push(await WAYS.changing?.())
    const removes = async () => must(await removeChild(meera.call, childId))
    // Removing the profile changes this post as well, so the two could wait for each other.
    await inLine(database(), { table: 'post', id: postId }, ...(isFirst ? [changes, removes] : [removes, changes]))
    const post = must(await seePost(meera.call, postId))
    expect(post.text).toBe(answers[0]?.ok ? 'Look' : 'Rain')
    expect(post).not.toHaveProperty('forChild')
    expect(await rowsOf('child')).toEqual([])
  })
})

describe('handing over a question for a child, at the same moment', () => {
  const cases = Object.keys(ENDS).flatMap((end) => [true, false].map((isFirst) => ({ end, isFirst })))
  it.each(cases)(
    'as $end (first: $isFirst): it arrives, and nothing is left of the child',
    async ({ end, isFirst }) => {
      const paati = await newPerson(outside.startServer(), 'Kamala')
      const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`
      await database().pool.query(add, [cousins.id, paati.id])
      const asked = await asks(meera.call, cousins, arjun, 'Look', { forChildId: childId })
      const { id: threadId } = must(asked).thread
      const answers: Result<unknown>[] = []
      const hands = async () => answers.push(await handOver(meera.call, threadId, paati))
      const ends = async () => must((await ENDS[end]?.()) ?? { ok: false, error: 'offline' })
      await inLine(database(), { table: 'child', id: childId }, ...(isFirst ? [hands, ends] : [ends, hands]))
      expect(answers).toMatchObject([{ ok: true }])
      const { rows } = await database().pool.query('select child_id from turn')
      expect(rows).toEqual([{ child_id: null }, { child_id: null }])
    },
  )
})
