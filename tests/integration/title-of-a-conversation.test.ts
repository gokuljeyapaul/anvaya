import type { Thread } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { PASSWORD, relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { asks, renames, seeThread, tells, titleFor } from '../support/conversations'
import { must } from '../support/people'
import { BAD, block, found, holdBack, NOT_FOUND, report, safeFamily, takeBackReport } from '../support/safety'
import type { SafeFamily } from '../support/safety'

/** SPEC 5.4. Meera asks Appa, and Arjun runs the circle. */
const LOOK_AGAIN = { ok: false, error: 'look_again' }
let family: SafeFamily
let thread: Thread
let kavya: Someone

beforeEach(async () => {
  family = await safeFamily()
  kavya = await relativeIn(family.world, family.circle, 'Kavya')
  thread = await asks(family.meera, family.circle, family.appa)
  await tells(family.appa, family.meera, thread)
  await family.world.settle()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('a title that is held leaves the one before for everybody else, and nobody can tell', async () => {
  const { world, arjun, meera, appa, circle } = family
  must(await renames(meera.call, thread, 'By the sea'))
  await world.settle()
  const others = [arjun, appa, kavya]
  const before = await Promise.all(others.map(({ call }) => found(call, circle)))
  const seen = must(await seeThread(appa.call, thread))

  must(await renames(meera.call, thread, `By the ${BAD}`))
  await world.settle()
  expect(must(await seeThread(meera.call, thread))).toMatchObject({ title: `By the ${BAD}`, check: { status: 'held' } })
  expect(await Promise.all(others.map(({ call }) => found(call, circle)))).toEqual(before)
  // Not even by when it was changed.
  expect(must(await seeThread(appa.call, thread))).toEqual(seen)
})

it('the other can give another title while one is held, and whoever gave that has to look again', async () => {
  const { world, meera, appa } = family
  must(await renames(meera.call, thread, `By the ${BAD}`))
  await world.settle()
  const { changedAt } = must(await seeThread(meera.call, thread))
  must(await renames(appa.call, thread, 'The storm'))
  await world.settle()
  expect(await renames(meera.call, thread, 'By the sea', changedAt)).toEqual(LOOK_AGAIN)
  expect(await titleFor(meera.call, thread)).toBe('The storm')
})

it('a title that is still being checked never replaces a newer one', async () => {
  const { world, meera, appa } = family
  const { changedAt = '' } = must(await seeThread(appa.call, thread))
  const letGo = holdBack(family)
  must(await renames(meera.call, thread, 'By the sea'))
  expect(must(await seeThread(meera.call, thread)).check).toMatchObject({ status: 'checking' })
  expect(await titleFor(appa.call, thread)).toBeUndefined()
  must(await renames(appa.call, thread, 'The storm', changedAt))
  letGo()
  await world.settle()
  for (const { call } of [meera, appa, kavya]) expect(await titleFor(call, thread)).toBe('The storm')
})

it('of two titles given at once, one is kept, and the other hears that they have to look again', async () => {
  const { world, meera, appa } = family
  const { changedAt = '' } = must(await seeThread(meera.call, thread))
  const both = await Promise.all([
    renames(meera.call, thread, 'By the sea', changedAt),
    renames(appa.call, thread, 'The storm', changedAt),
  ])
  await world.settle()
  expect(both.filter(({ ok }) => ok)).toHaveLength(1)
  expect(both.filter(({ ok }) => !ok)).toEqual([LOOK_AGAIN])
  const kept = both[0].ok ? 'By the sea' : 'The storm'
  for (const { call } of [meera, appa, kavya]) expect(await titleFor(call, thread)).toBe(kept)
})

it('taking it away works at once, and whoever still saw it has to look again', async () => {
  const { world, meera, appa } = family
  must(await renames(meera.call, thread, 'By the sea'))
  await world.settle()
  const { changedAt } = must(await seeThread(meera.call, thread))
  world.safety.asked = []
  expect(must(await renames(appa.call, thread, null)).title).toBeUndefined()
  expect(world.safety.asked).toEqual([])
  expect(await titleFor(kavya.call, thread)).toBeUndefined()
  expect(await renames(meera.call, thread, 'Again', changedAt)).toEqual(LOOK_AGAIN)
})

it('a title is reported like the rest: hidden from one, closed by two, and there again after a change or a report taken back', async () => {
  const { world, arjun, meera, appa } = family
  must(await renames(meera.call, thread, 'By the sea'))
  await world.settle()
  const what = { kind: 'thread', id: thread.id } as const
  expect(await report(meera.call, what)).toEqual(NOT_FOUND)
  must(await report(arjun.call, what))
  await world.settle()
  expect(await titleFor(arjun.call, thread)).toBeUndefined()
  expect(await titleFor(kavya.call, thread)).toBe('By the sea')

  const theirs = must(await report(kavya.call, what))
  await world.settle()
  expect(await titleFor(appa.call, thread)).toBeUndefined()
  expect(must(await seeThread(meera.call, thread))).toMatchObject({ title: 'By the sea', check: { status: 'held' } })
  // Only the title was reported, and not what is told under it.
  expect(must(await seeThread(arjun.call, thread)).turns).toHaveLength(2)

  must(await renames(appa.call, thread, 'The storm'))
  await world.settle()
  expect(await titleFor(meera.call, thread)).toBe('The storm')
  // For whoever reported it, titles here stay hidden until they take that back, as with a post that was changed.
  expect(await titleFor(kavya.call, thread)).toBeUndefined()
  must(await takeBackReport(kavya.call, theirs.id))
  expect(await titleFor(kavya.call, thread)).toBe('The storm')
})

it('one person alone can’t close a title, whatever they say it is, nor keep the next one away', async () => {
  const { world, arjun, meera, appa } = family
  must(await renames(meera.call, thread, 'By the sea'))
  await world.settle()
  must(await report(arjun.call, { kind: 'thread', id: thread.id }, 'child_sexual'))
  await world.settle()
  expect(await titleFor(arjun.call, thread)).toBeUndefined()
  for (const { call } of [appa, kavya]) expect(await titleFor(call, thread)).toBe('By the sea')
  must(await renames(appa.call, thread, 'The storm'))
  await world.settle()
  for (const { call } of [meera, kavya]) expect(await titleFor(call, thread)).toBe('The storm')
})

it('nobody can report a title that isn’t there for them', async () => {
  const { world, arjun, meera } = family
  const what = { kind: 'thread', id: thread.id } as const
  expect(await report(arjun.call, what)).toEqual(NOT_FOUND)
  must(await renames(meera.call, thread, `By the ${BAD}`))
  await world.settle()
  expect(await report(arjun.call, what)).toEqual(NOT_FOUND)
  expect(await report(arjun.call, { kind: 'thread', id: crypto.randomUUID() })).toEqual(NOT_FOUND)
})

it('whoever blocked the one who gave it doesn’t read it, and everybody else does', async () => {
  const { world, arjun, meera, appa } = family
  must(await renames(meera.call, thread, 'By the sea'))
  await world.settle()
  must(await block(arjun.call, meera))
  expect(await titleFor(arjun.call, thread)).toBeUndefined()
  expect(await titleFor(appa.call, thread)).toBe('By the sea')
})

it('a title goes with the account of whoever gave it, and so does one that waits', async () => {
  const { world, meera, appa } = family
  must(await renames(meera.call, thread, 'By the sea'))
  await world.settle()
  must(await renames(meera.call, thread, `By the ${BAD}`))
  await world.settle()
  expect(await titleFor(appa.call, thread)).toBe('By the sea')
  must(await closeAccount(meera.call, { password: PASSWORD }))
  expect(await titleFor(appa.call, thread)).toBeUndefined()
  expect((await world.db.query('select title, titled_by, wanted_title from thread')).rows).toEqual([
    { title: null, titled_by: null, wanted_title: null },
  ])
})

it('a title is some words, and not too many', async () => {
  const { meera } = family
  for (const title of ['', '   ', 'x'.repeat(201)]) {
    expect(await renames(meera.call, thread, title)).toEqual({ ok: false, error: 'invalid_request' })
  }
})
