import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { openView } from '../support/children'
import { PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { connects, opensLine } from '../support/live-line'
import { must } from '../support/people'
import { disputedPost, onlyCase, shutDown, twoAdmins } from '../support/safety'
import { deletePost, writes } from '../support/timelines'

/** SPEC 28.4 and 28.6, when whoever holds the lines is down, or never answers. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  // It says that a line couldn't be ended, and never whose.
  for (const problem of family.world.problems.map(String)) {
    expect(problem).toContain('A live line could not be ended at once')
  }
})

const signIn = (call: CalmFamily['arjun']['call'], email: string) => call('signIn', { email, password: PASSWORD })

const WAYS: Record<string, () => Promise<unknown>> = {
  'signing out': async () => must(await family.meera.call('signOut', {})),
  'a child’s view': async () => must(await openView(family.meera.call, family.childId)),
  'closing the account': async () => must(await closeAccount(family.meera.call, { password: PASSWORD })),
}

describe('while nobody answers', () => {
  it.each(Object.keys(WAYS))('%s is over within seconds, and the line ends once somebody answers', async (name) => {
    const { world, meera } = family
    const line = await opensLine(world, meera.call)
    world.live.isSilent = true
    const began = Date.now()
    await WAYS[name]?.()
    expect(Date.now() - began).toBeLessThan(5000)
    await world.settle()
    expect(line.isOpen).toBe(true)
    world.live.isSilent = false
    await world.tick()
    expect(line.isOpen).toBe(false)
  })

  it('an admin still closes an account', async () => {
    const { world, arjun } = family
    const { first } = await twoAdmins(world)
    await disputedPost(family)
    const { id } = await onlyCase(first.call)
    const line = await opensLine(world, arjun.call)
    world.live.isSilent = true
    must(await shutDown(first.call, id, 'account', 'now'))
    world.live.isSilent = false
    await world.tick()
    expect(line.isOpen).toBe(false)
  })

  it('the minute goes on with its other work, and no screen waits for its line', async () => {
    const { world, arjun, meera, circle } = family
    await writes(arjun.call, 'Our news', [circle])
    world.live.isSilent = true
    const began = Date.now()
    await world.tick()
    expect(await connects(world, meera.call)).toMatchObject({ status: 501, code: 'not_ready' })
    expect(Date.now() - began).toBeLessThan(10_000)
  })
})

describe('a line that couldn’t be ended', () => {
  it('hears nothing any more, while the other phone does', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'Our news', [circle])
    await world.settle()
    const other = world.browser()
    must(await signIn(other, 'meera@example.com'))
    const [old, stays] = [await opensLine(world, meera.call), await opensLine(world, other)]
    world.live.isDown = true
    must(await meera.call('signOut', {}))
    await world.settle()
    expect(old.isOpen).toBe(true)
    world.live.isDown = false
    must(await deletePost(arjun.call, postId))
    await world.settle()
    expect([old.isOpen, old.heard]).toEqual([false, []])
    expect([stays.isOpen, stays.heard.length > 0]).toEqual([true, true])
  })

  it('is tried again every minute until it has ended, and then forgotten', async () => {
    const { world, meera } = family
    const left = async () => (await world.db.query('select * from hang_up')).rows
    const line = await opensLine(world, meera.call)
    world.live.isDown = true
    must(await meera.call('signOut', {}))
    await world.tick()
    expect(line.isOpen).toBe(true)
    // Nothing there leads to anybody.
    expect(JSON.stringify(await left())).not.toContain(meera.id)
    expect(await left()).toHaveLength(1)
    world.live.isDown = false
    await world.tick()
    expect(line.isOpen).toBe(false)
    expect(await left()).toEqual([])
  })

  it('is forgotten after an hour, when it has ended by itself', async () => {
    const { world, meera } = family
    world.live.isDown = true
    must(await meera.call('signOut', {}))
    await world.db.query(`update hang_up set wanted_at = wanted_at - interval '61 minutes'`)
    await world.tick()
    expect((await world.db.query('select * from hang_up')).rows).toEqual([])
  })
})
