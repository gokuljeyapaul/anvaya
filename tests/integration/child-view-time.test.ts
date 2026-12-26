import type { Circle } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { createChild, endViews, handedOver, leaveView, NOT_FOUND, openView, seePhones } from '../support/children'
import { seeStories, seeStory, seeView, shelves, VIEW_OPEN, withAChild } from '../support/children'
import { PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { seeCircles } from '../support/home'
import { minutesPass } from '../support/letter-drafts'
import { must } from '../support/people'
import { askParent, becomeParent } from '../support/parents'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
beforeEach(async () => {
  world = await createWorld()
})

const OVER = { name: 'Kuttima', secondsLeft: 0 }
const NOTHING = { items: [], next: null }

/** Another browser of the same parent. */
async function another(): Promise<Call> {
  const call = world.browser()
  must(await call('signIn', { email: 'meera@example.com', password: PASSWORD }))
  return call
}

async function withAnotherParent(first: Call, second: Someone, childId: string, circle: Pick<Circle, 'id'>) {
  must(await askParent(first, childId, second))
  must(await becomeParent(second.call, childId, [circle]))
}

async function expectOver(phone: Call, turnId: string) {
  expect(must(await seeView(phone))).toEqual(OVER)
  expect(must(await seeStories(phone))).toEqual(NOTHING)
  expect(await seeStory(phone, turnId)).toEqual(NOT_FOUND)
  expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
}

describe('a time limit', () => {
  it.each([
    ['10_minutes', 10],
    ['20_minutes', 20],
    ['30_minutes', 30],
  ])('of %s ends the shelf, every story and every new link', async (timeLimit, minutes) => {
    const { phone, storyId } = await handedOver(world, timeLimit)
    await minutesPass(world, minutes - 1)
    const { secondsLeft } = must(await seeView(phone))
    expect(secondsLeft).toBeGreaterThan(0)
    expect(secondsLeft).toBeLessThanOrEqual(60)
    must(await seeStory(phone, storyId))
    await minutesPass(world, 1)
    await expectOver(phone, storyId)
  })

  it('isn’t there when none was chosen, also for a page that never asked', async () => {
    const { phone, meera, child, storyId } = await handedOver(world, 'no_limit')
    await minutesPass(world, 24 * 60)
    expect(must(await seeView(phone))).toEqual({ name: 'Kuttima' })
    must(await seeStory(phone, storyId))
    must(await leaveView(phone, { password: PASSWORD }))
    must(await openView(meera.call, child.id))
    expect(must(await seeView(phone))).toEqual({ name: 'Kuttima' })
  })

  it('doesn’t begin anew when it is pressed twice, and nothing on the phone gets more', async () => {
    const { phone, child, storyId } = await handedOver(world, '10_minutes')
    await minutesPass(world, 9)
    for (const longer of ['30_minutes', 'no_limit', undefined]) {
      expect(await openView(phone, child.id, longer)).toEqual(VIEW_OPEN)
    }
    expect(await endViews(phone, child.id)).toEqual(VIEW_OPEN)
    await minutesPass(world, 1)
    expect(await openView(phone, child.id, '30_minutes')).toEqual(VIEW_OPEN)
    await expectOver(phone, storyId)
  })

  it('keeps the first of two that were sent at the same moment', async () => {
    const { meera, child } = await withAChild(world)
    const both = await Promise.all(['10_minutes', 'no_limit'].map((one) => openView(meera.call, child.id, one)))
    expect(both.some(({ ok }) => ok)).toBe(true)
    const { rows } = await world.db.query<{ count: number }>('select count(*)::int as count from child_view')
    expect(rows).toEqual([{ count: 1 }])
    const left = must(await seeView(meera.call)).secondsLeft
    await openView(meera.call, child.id, '30_minutes')
    expect(must(await seeView(meera.call)).secondsLeft ?? null).toBe(left ?? null)
  })

  it('takes the password for more, and a new one can then be chosen', async () => {
    const { phone, child, storyId } = await handedOver(world, '10_minutes')
    await minutesPass(world, 10)
    expect((await leaveView(phone, { password: 'a-guess-by-a-child' })).ok).toBe(false)
    await expectOver(phone, storyId)
    must(await leaveView(phone, { password: PASSWORD }))
    must(await seeCircles(phone))
    must(await openView(phone, child.id, '20_minutes'))
    must(await seeStory(phone, storyId))
  })
})

describe('the last choice', () => {
  it('is kept for that child and that parent, until another is made', async () => {
    const { arjun, meera, circle, child } = await withAChild(world)
    await withAnotherParent(meera.call, arjun, child.id, circle)
    const other = must(await createChild(meera.call, circle))
    const last = async (call: Call, childId: string) => must(await seePhones(call, childId)).lastTimeLimit
    expect(await last(meera.call, child.id)).toBeNull()
    must(await openView(meera.call, child.id, '20_minutes'))
    const phone = await another()
    expect(await last(phone, child.id)).toBe('20_minutes')
    expect(await last(phone, other.id)).toBeNull()
    expect(await last(arjun.call, child.id)).toBeNull()
    // A page that never asked has chosen nothing.
    must(await openView(await another(), child.id))
    expect(await last(phone, child.id)).toBe('20_minutes')
    must(await openView(await another(), child.id, 'no_limit'))
    expect(await last(phone, child.id)).toBe('no_limit')
  })
})

describe('from another phone of the parent', () => {
  it('shows each phone that is in the child’s view, and ends them all', async () => {
    const { phone, child, storyId } = await handedOver(world, '10_minutes')
    const [tablet, herOther] = [await another(), await another()]
    must(await openView(tablet, child.id, 'no_limit'))
    const { openOn } = must(await seePhones(herOther, child.id))
    expect(openOn).toHaveLength(2)
    expect(openOn.map(({ until }) => until === null)).toEqual([false, true])
    must(await endViews(herOther, child.id))
    expect(must(await seePhones(herOther, child.id)).openOn).toEqual([])
    for (const one of [phone, tablet]) {
      expect(must(await seeView(one))).toEqual({ ...OVER, endedByParent: true })
      expect(must(await seeStories(one))).toEqual(NOTHING)
      expect(await seeStory(one, storyId)).toEqual(NOT_FOUND)
      expect(await seeCircles(one)).toEqual(VIEW_OPEN)
    }
    // Her own other phone stays hers, and it can be done again.
    must(await seeCircles(herOther))
    must(await endViews(herOther, child.id))
    must(await leaveView(phone, { password: PASSWORD }))
    must(await seeCircles(phone))
  })

  it('no longer shows one whose time is over', async () => {
    const { child } = await handedOver(world, '10_minutes')
    await minutesPass(world, 10)
    expect(must(await seePhones(await another(), child.id)).openOn).toEqual([])
  })

  it('no longer shows one that has been signed out', async () => {
    const { child } = await handedOver(world)
    const herOther = await another()
    expect(must(await seePhones(herOther, child.id)).openOn).toHaveLength(1)
    must(await herOther('signOutOthers', {}))
    expect(must(await seePhones(herOther, child.id)).openOn).toEqual([])
  })

  it('is only about that child', async () => {
    const { phone, circle, child, storyId } = await handedOver(world, '10_minutes')
    const herOther = await another()
    const other = must(await createChild(herOther, circle))
    must(await endViews(herOther, other.id))
    expect(must(await seePhones(herOther, other.id)).openOn).toEqual([])
    must(await seeStory(phone, storyId))
    expect(must(await seePhones(herOther, child.id)).openOn).toHaveLength(1)
  })

  it('says nothing of the other parent’s phones, and ends none of them', async () => {
    const { arjun, meera, circle, child, storyId } = await withAChild(world)
    await withAnotherParent(meera.call, arjun, child.id, circle)
    await shelves(meera.call, child.id, storyId)
    must(await openView(meera.call, child.id, '30_minutes'))
    expect(must(await seePhones(arjun.call, child.id))).toEqual({ openOn: [], lastTimeLimit: null })
    must(await endViews(arjun.call, child.id))
    must(await seeStory(meera.call, storyId))
  })

  it('is not there for anybody else', async () => {
    const { arjun, child, storyId, phone } = await handedOver(world, '10_minutes')
    expect(await seePhones(arjun.call, child.id)).toEqual(NOT_FOUND)
    expect(await endViews(arjun.call, child.id)).toEqual(NOT_FOUND)
    must(await seeStory(phone, storyId))
  })
})
