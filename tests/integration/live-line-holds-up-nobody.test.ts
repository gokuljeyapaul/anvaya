import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { PASSWORD } from '../support/circles'
import { connects, opensLine } from '../support/live-line'
import { passkeyPerson, recoverWith } from '../support/passkeys'
import { must } from '../support/people'
import { deletePost, writes } from '../support/timelines'

/** SPEC 28.4 and 28.6, when only one person's lines are stuck, and somebody may have made it so. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
let postId: string
beforeEach(async () => {
  family = await calmFamily()
  postId = await writes(family.arjun.call, 'Our news', [family.circle])
  await family.world.settle()
  await family.world.tick()
})

/** From now on whoever holds the lines of this one person never answers. */
function silences(name: string): void {
  const { live } = family.world
  const before = { ...live }
  const never = () => new Promise<never>(() => undefined)
  live.ring = (who) => (who === name ? never() : before.ring(who))
  live.hangUp = (who, which) => (who === name ? never() : before.hangUp(who, which))
}
const since = (began: number) => Date.now() - began

describe('while the lines of one person never answer', () => {
  it('others are rung at once, and whoever changed something waits for nobody', async () => {
    const { world, arjun, meera, appa } = family
    const [stuck, hers] = [await opensLine(world, appa.call), await opensLine(world, meera.call)]
    silences(stuck.name)
    const began = Date.now()
    must(await deletePost(arjun.call, postId))
    expect(since(began)).toBeLessThan(1500)
    await vi.waitFor(() => {
      expect(hers.heard).not.toEqual([])
    }, 1000)
    await world.settle()
  })

  it('others sign out at once, and every line of theirs ends', async () => {
    const { world, meera, appa } = family
    const [stuck, hers] = [await opensLine(world, appa.call), await opensLine(world, meera.call)]
    silences(stuck.name)
    must(await appa.call('signOut', {}))
    const began = Date.now()
    must(await meera.call('signOut', {}))
    expect(since(began)).toBeLessThan(1500)
    expect(hers.isOpen).toBe(false)
  })

  it('and have to end, others are rung by the minute’s work all the same', async () => {
    const { world, arjun, meera, appa } = family
    const [stuck, hers] = [await opensLine(world, appa.call), await opensLine(world, meera.call)]
    silences(stuck.name)
    must(await appa.call('signOut', {}))
    world.live.isDown = true
    must(await deletePost(arjun.call, postId))
    await world.settle()
    expect(hers.heard).toEqual([])
    world.live.isDown = false
    const began = Date.now()
    await world.tick()
    expect(hers.heard).not.toEqual([])
    expect(since(began)).toBeLessThan(10_000)
  })
})

describe('a line and its session', () => {
  it('ends when somebody comes back in with their recovery code, on every phone from before', async () => {
    const { world } = family
    const person = await passkeyPerson(world, 'Kavya')
    const line = await opensLine(world, person.call)
    must(await recoverWith(world.browser(), person.recoveryCode))
    expect(line.isOpen).toBe(false)
    expect((await connects(world, person.call)).line).toBeNull()
  })

  it('one that was opened after all others were signed out isn’t taken for one of them', async () => {
    const { world, meera } = family
    const old = await opensLine(world, meera.call)
    must(await meera.call('signOut', {}))
    must(await meera.call('signIn', { email: 'meera@example.com', password: PASSWORD }))
    const line = await opensLine(world, meera.call)
    await world.tick()
    expect([old.isOpen, line.isOpen]).toEqual([false, true])
  })
})
