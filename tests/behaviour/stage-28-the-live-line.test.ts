import { LINK_HEADER, LIVE } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { calmFamily, NOTHING, seeChanges, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { linkTokenIn } from '../support/browser'
import { openView } from '../support/children'
import { newPerson, PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { connects, opensLine, rings } from '../support/live-line'
import { changePassword, signOutOthers } from '../support/passkeys'
import { arjunAsksAppa, must } from '../support/people'
import { BAD, block } from '../support/safety'
import { seePost, sharePost, unsharePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('28.1 Within two seconds after something was taken back, another open screen was told to ask, and hears what to drop.', async () => {
  const { world, arjun, meera, circle } = family
  const postId = await writes(arjun.call, 'Our news', [circle])
  await world.settle()
  const line = await opensLine(world, meera.call)
  const hears = await watches(meera.call)
  // Emails and checks can take long. Whoever has to drop something comes first.
  world.safety.before = () => new Promise((resolve) => setTimeout(resolve, 3000))
  await writes(arjun.call, 'Another', [circle])
  const began = Date.now()
  must(await unsharePost(arjun.call, postId, circle))
  await vi.waitFor(() => {
    expect(line.heardAt.some((at) => at >= began)).toBe(true)
  }, 2000)
  expect(await hears()).toMatchObject({ gone: [{ kind: 'post', id: postId }] })
  world.safety.before = () => Promise.resolve()
  await world.settle()
})

it('28.2 The live line says “ask again”, and nothing else.', async () => {
  const { world, arjun, meera, circle } = family
  const line = await opensLine(world, meera.call)
  const postId = await writes(arjun.call, 'Our news', [circle])
  await world.settle()
  must(await unsharePost(arjun.call, postId, circle))
  await world.settle()
  expect(new Set(line.heard)).toEqual(new Set([LIVE.ring]))
  // Its name can end up in a log somewhere, so it says nothing either.
  expect(line.name).not.toContain(meera.id)
  expect(line.name.length).toBeGreaterThan(20)
  expect(world.cookieOf(meera.call)).not.toContain(line.session)
})

it('28.3 Only somebody signed in, on our own website, gets one. Not a phone in a child’s hand, and not whoever holds a private link.', async () => {
  const { world, arjun, meera, childId } = family
  expect(await connects(world, world.browser())).toEqual({ status: 401, code: 'sign_in_required', line: null })
  for (const origin of ['https://example.com', 'null', '']) {
    expect(await connects(world, meera.call, { origin })).toEqual({ status: 403, code: 'wrong_origin', line: null })
  }
  must(await openView(meera.call, childId))
  expect(await connects(world, meera.call)).toEqual({ status: 403, code: 'child_view_open', line: null })
  expect((await connects(world, arjun.call)).line).not.toBeNull()

  // Last, because every world begins with an empty database.
  const other = await createWorld()
  const { linkUrl } = await arjunAsksAppa(other)
  const holder = await connects(other, other.browser(), { [LINK_HEADER]: linkTokenIn(linkUrl) })
  expect(holder).toEqual({ status: 401, code: 'sign_in_required', line: null })
})

it('28.4 It ends at once with what it was opened with: signing out, another password, a child’s view, or the account.', async () => {
  const { world, arjun, meera, appa, childId } = family
  const secondPhone = world.browser()
  must(await secondPhone('signIn', { email: 'arjun@example.com', password: PASSWORD }))
  const [here, there] = [await opensLine(world, arjun.call), await opensLine(world, secondPhone)]
  must(await signOutOthers(arjun.call))
  expect([here.isOpen, there.isOpen]).toEqual([true, false])

  must(await secondPhone('signIn', { email: 'arjun@example.com', password: PASSWORD }))
  const again = await opensLine(world, secondPhone)
  must(await changePassword(arjun.call, 'a-better-password', { password: PASSWORD }))
  expect([here.isOpen, again.isOpen]).toEqual([true, false])
  must(await arjun.call('signOut', {}))
  expect(here.isOpen).toBe(false)

  const thief = await opensLine(world, meera.call)
  must(await meera.call('requestPasswordReset', { email: 'meera@example.com' }))
  await world.settle()
  const token = world.signIn.resets[0]?.token ?? ''
  must(await world.browser()('finishPasswordReset', { token, password: 'a-better-password' }))
  expect(thief.isOpen).toBe(false)
  must(await meera.call('signIn', { email: 'meera@example.com', password: 'a-better-password' }))

  const hers = await opensLine(world, meera.call)
  must(await openView(meera.call, childId))
  expect(hers.isOpen).toBe(false)
  const his = await opensLine(world, appa.call)
  must(await closeAccount(appa.call, { password: PASSWORD }))
  expect(his.isOpen).toBe(false)
  // And at the latest after an hour, when the screen has to show again who it is.
  expect(his.endsAt - Date.now()).toBeLessThanOrEqual(60 * 60_000)
})

it('28.5 Only those are told whose view has changed. What waits, is held or was stopped tells nobody but its author.', async () => {
  const { world, arjun, meera, appa, circle } = family
  const stranger = await newPerson(world, 'Stranger')
  const lines = {
    meera: rings(await opensLine(world, meera.call)),
    appa: rings(await opensLine(world, appa.call)),
    stranger: rings(await opensLine(world, stranger.call)),
  }
  const told = () => Object.fromEntries(Object.entries(lines).map(([who, count]) => [who, count() > 0]))
  const NOBODY = { meera: false, appa: false, stranger: false }

  const [waiting, stopped] = [await writes(arjun.call, 'Our secret'), await writes(arjun.call, 'So angry')]
  must(await sharePost(arjun.call, waiting, circle))
  must(await sharePost(arjun.call, stopped, circle))
  await writes(arjun.call, `This ${BAD}`, [circle])
  await world.settle()
  must(await unsharePost(arjun.call, stopped, circle))
  await world.tick()
  expect(told()).toEqual(NOBODY)

  await waitIsOver(world)
  expect(told()).toEqual({ meera: true, appa: true, stranger: false })
  must(await block(meera.call, arjun))
  await world.settle()
  expect(told()).toEqual({ meera: true, appa: false, stranger: false })
  must(await unsharePost(arjun.call, waiting, circle))
  await world.settle()
  // She couldn't see it any more, so to her nothing has happened. Not even the bell may tell her.
  expect(told()).toEqual({ meera: false, appa: true, stranger: false })
})

it('28.6 When somebody couldn’t be reached, they are told again every minute until they were, and meanwhile screens know to ask often.', async () => {
  const { world, arjun, meera, circle } = family
  const postId = await writes(arjun.call, 'Our news', [circle])
  await world.settle()
  const line = await opensLine(world, meera.call)
  const count = rings(line)
  world.live.isDown = true
  must(await unsharePost(arjun.call, postId, circle))
  await world.tick()
  expect(count()).toBe(0)
  expect(await seePost(meera.call, postId)).toMatchObject({ ok: false })
  expect(must(await seeChanges(meera.call))).toMatchObject({ live: false })
  world.live.isDown = false
  await world.tick()
  expect(count()).toBeGreaterThan(0)
  expect(must(await seeChanges(meera.call))).toMatchObject({ live: true })
  await world.tick()
  expect(count()).toBe(0)
})

it('28.7 Without live lines everything works, and screens ask every few seconds.', async () => {
  const { world, arjun, meera, circle } = family
  world.withoutLive()
  const postId = await writes(arjun.call, 'Our news', [circle])
  await world.settle()
  expect(await connects(world, meera.call)).toEqual({ status: 501, code: 'not_ready', line: null })
  const first = must(await seeChanges(meera.call))
  expect(first).toMatchObject({ live: false, askAgainInSeconds: 5 })
  must(await unsharePost(arjun.call, postId, circle))
  const said = must(await seeChanges(meera.call, first.next))
  expect(said).toMatchObject({ ...NOTHING, gone: [{ kind: 'post', id: postId }] })
})

it('28.8 One connection to the internet can’t open lines without end.', async () => {
  const { world, meera } = family
  const other = { 'cf-connecting-ip': '198.51.100.4' }
  const said: number[] = []
  for (let time = 0; time < 601; time += 1) said.push((await connects(world, meera.call, other)).status)
  expect(said.slice(0, 600).every((status) => status === 200)).toBe(true)
  expect(await connects(world, meera.call, other)).toMatchObject({ status: 429, code: 'too_many_tries', line: null })
  expect((await connects(world, meera.call)).status).toBe(200)
})
