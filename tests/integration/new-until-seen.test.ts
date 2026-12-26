import type { Circle } from '@anvaya/shared'
import { beforeEach, expect, it } from 'vitest'
import { invitationFor, invite, leaveCircle, newPerson, PASSWORD, relativeIn, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { asks } from '../support/conversations'
import { hearsThread } from '../support/home'
import { accepts } from '../support/invitations'
import { removeLetter, writeTo, writeToAll } from '../support/letters'
import { createMemory, deleteMemory } from '../support/memories'
import { must } from '../support/people'
import { block, report, unblock } from '../support/safety'
import { hasNew, isNew, markSeen } from '../support/seen'
import { deletePost, seeCircleTimeline, sharePost, unsharePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 8.11 and 8.12. */
let world: World
let arjun: Someone
let meera: Someone
let family: Circle
let cousins: Circle
beforeEach(async () => {
  world = await createWorld()
  arjun = await newPerson(world, 'Arjun')
  family = must(await startAlone(arjun.call, 'Raman family'))
  cousins = must(await startAlone(arjun.call, 'Cousins'))
  meera = await relativeIn(world, family, 'Meera')
})
const HIDDEN = { ok: false, error: 'not_found' }
const kept = async () => (await world.db.query('select * from seen')).rows.length
const remember = async (title: string, circle = family) =>
  must(await createMemory(arjun.call, { title, circleIds: [circle.id] })).id

it('only what they can see can be marked, and nothing that isn’t there', async () => {
  const [post, memory] = [await writes(arjun.call, 'Elsewhere', [cousins]), await remember('Elsewhere', cousins)]
  const kamala = await relativeIn(world, family, 'Kamala')
  const letter = must(await writeTo(arjun.call, family, kamala, 'Only for you')).id
  const later = new Date(Date.now() + 9e7).toISOString()
  const coming = must(await writeTo(arjun.call, family, meera, 'Slowly', { at: later })).id
  const things = [
    ['post', post],
    ['memory', memory],
    ['letter', letter],
    ['letter', coming],
  ] as const
  for (const [kind, id] of [...things, ['post', crypto.randomUUID()] as const, ['post', memory] as const]) {
    expect(await markSeen(meera.call, kind, id), kind).toEqual(HIDDEN)
  }
  expect(await markSeen(meera.call, 'turn', post)).toEqual({ ok: false, error: 'invalid_request' })
  expect(await markSeen(world.browser(), 'post', post)).toEqual({ ok: false, error: 'sign_in_required' })
  expect(await kept()).toBe(0)
})

it('one’s own needs no marking, and marking twice changes nothing', async () => {
  const post = await writes(arjun.call, 'The beach', [family])
  must(await markSeen(arjun.call, 'post', post))
  expect(await kept()).toBe(0)
  for (let n = 0; n < 2; n += 1) must(await markSeen(meera.call, 'post', post))
  expect(await kept()).toBe(1)
})

it('each has seen it for themselves, and only one circle lights up', async () => {
  const kamala = await relativeIn(world, family, 'Kamala')
  must(await invite(arjun.call, cousins, 'Meera'))
  must(await accepts(meera.call, await invitationFor(world, 'Meera')))
  const post = await writes(arjun.call, 'The beach', [family])
  expect([await hasNew(meera.call, family), await hasNew(meera.call, cousins)]).toEqual([true, false])
  must(await markSeen(meera.call, 'post', post))
  expect([await isNew(meera.call, post), await isNew(kamala.call, post)]).toEqual([false, true])
  // Once seen it stays so, wherever else it turns up.
  must(await sharePost(arjun.call, post, cousins))
  expect(await hasNew(meera.call, cousins)).toBe(false)
})

it('something older is new when it is shared for the first time', async () => {
  const post = await writes(arjun.call, 'For later')
  expect(await isNew(meera.call, post)).toBeUndefined()
  must(await sharePost(arjun.call, post, family))
  expect([await isNew(meera.call, post), await hasNew(meera.call, family)]).toEqual([true, true])
  must(await unsharePost(arjun.call, post, family))
  expect(await hasNew(meera.call, family)).toBe(false)
})

it('a letter to one person is new on their own timeline, and says nothing at the circle', async () => {
  const { id } = must(await writeTo(arjun.call, family, meera, 'Only for you'))
  expect([await isNew(meera.call, id), await hasNew(meera.call, family)]).toEqual([true, false])
  must(await markSeen(meera.call, 'letter', id))
  expect(await isNew(meera.call, id)).toBe(false)
  must(await writeToAll(arjun.call, family, 'For all'))
  expect(await hasNew(meera.call, family)).toBe(true)
})

it('what was reported, or comes from somebody they blocked, lights nothing up', async () => {
  const post = await writes(arjun.call, 'The beach', [family])
  must(await block(meera.call, arjun))
  expect(await hasNew(meera.call, family)).toBe(false)
  must(await unblock(meera.call, arjun))
  expect(await hasNew(meera.call, family)).toBe(true)
  must(await report(meera.call, { kind: 'post', id: post }))
  expect(await hasNew(meera.call, family)).toBe(false)
  expect(await markSeen(meera.call, 'post', post)).toEqual(HIDDEN)
})

it('a question with all that belongs to it is new until it was heard', async () => {
  const { id: threadId } = await asks(arjun, family, meera)
  const entry = async ({ call }: Someone) => must(await seeCircleTimeline(call, family)).items[0]?.isNew
  expect([await entry(meera), await entry(arjun)]).toEqual([true, false])
  await hearsThread(meera.call, threadId)
  expect([await entry(meera), await hasNew(meera.call, family)]).toEqual([false, false])
})

it('whoever comes back begins afresh, and nothing is kept of what they had opened', async () => {
  const [opened, unopened] = [await writes(arjun.call, 'One', [family]), await writes(arjun.call, 'Two', [family])]
  must(await markSeen(meera.call, 'post', opened))
  must(await leaveCircle(meera.call, family))
  expect(await kept()).toBe(0)
  await writes(arjun.call, 'While she was away', [family])
  must(await invite(arjun.call, family, 'Meera'))
  must(await accepts(meera.call, await invitationFor(world, 'Meera')))
  expect([await isNew(meera.call, opened), await isNew(meera.call, unopened)]).toEqual([false, false])
  expect(await hasNew(meera.call, family)).toBe(false)
  await writes(arjun.call, 'Welcome back', [family])
  expect(await hasNew(meera.call, family)).toBe(true)
})

it('it goes with the thing, and with the account', async () => {
  const post = await writes(arjun.call, 'The beach', [family])
  const memory = await remember('Summer')
  const { id: letter } = must(await writeTo(arjun.call, family, meera, 'Only for you'))
  const marks = [
    ['post', post],
    ['memory', memory],
    ['letter', letter],
  ] as const
  for (const [kind, id] of marks) must(await markSeen(meera.call, kind, id))
  expect(await kept()).toBe(3)
  must(await deletePost(arjun.call, post))
  must(await deleteMemory(arjun.call, memory))
  expect(await kept()).toBe(1)
  for (const { call } of [arjun, meera]) must(await removeLetter(call, letter))
  expect(await kept()).toBe(0)

  must(await markSeen(meera.call, 'post', await writes(arjun.call, 'Again', [family])))
  must(await closeAccount(meera.call, { password: PASSWORD }))
  expect(await kept()).toBe(0)
})

it('it goes with the circle, unless they still see the thing in another one', async () => {
  must(await invite(arjun.call, cousins, 'Meera'))
  must(await accepts(meera.call, await invitationFor(world, 'Meera')))
  const [both, one] = [await writes(arjun.call, 'Both', [family, cousins]), await writes(arjun.call, 'One', [cousins])]
  for (const id of [both, one]) must(await markSeen(meera.call, 'post', id))
  must(await closeCircle(arjun.call, cousins, 'Cousins', { password: PASSWORD }))
  expect(await kept()).toBe(1)
  expect(await isNew(meera.call, both)).toBe(false)
})

it('what was there before the migration isn’t new, and what comes afterwards is', async () => {
  const old = await writes(arjun.call, 'Long ago', [family])
  // As the migration leaves everybody who was there already.
  await world.db.query('update circle_member set came_at = now()')
  expect(await hasNew(meera.call, family)).toBe(false)
  const now = await writes(arjun.call, 'Today', [family])
  expect([await isNew(meera.call, old), await isNew(meera.call, now)]).toEqual([false, true])
})
