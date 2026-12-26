import type { Thread } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTHING, watches } from '../support/calm'
import type { Changes } from '../support/calm'
import { leaveCircle } from '../support/circles'
import type { Someone } from '../support/circles'
import { seeThread } from '../support/conversations'
import { asks } from '../support/gatherings'
import { seeLetter, sendLetter } from '../support/letters'
import {
  allowChild,
  askParent,
  becomeParent,
  childrenIn,
  circlesOf,
  keepChildOut,
  parentRequests,
  stepBack,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { dispute, found, NOT_FOUND, onlyCase, openAgain, postOf, shutDown, twoAdmins, WAR } from '../support/safety'
import { childs, seeMyTag, setMyTag, tagSeen } from '../support/tags'
import { seePost, seesIn, writes } from '../support/timelines'

/** SPEC 30: a second parent says yes while an admin has closed a circle. Nothing ends in it before they have answered. */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 90_000 })

let family: TwoCircles
let admins: { first: Someone; second: Someone }
let caseId: string
let made: { postId: string; both: string; thread: Pick<Thread, 'id'>; letterId: string }

/** The cousins' circle is closed for now, with all of this in it for the child. Arjun is asked. */
beforeEach(async () => {
  family = await twoCircles()
  admins = await twoAdmins(family.world)
  const { world, meera, arjun, suresh, circle, cousins, child } = family
  const forChildId = child.id
  for (const home of [circle, cousins]) must(await allowChild(meera.call, child.id, home))
  const letter = { to: { personId: suresh.id }, text: 'From her', sendAs: 'now', forChildId } as const
  made = {
    postId: await writes(meera.call, 'Her first step', [cousins], { forChildId }),
    both: await writes(meera.call, 'In both', [circle, cousins], { forChildId }),
    thread: must(await asks(meera.call, cousins, suresh, 'What did you play?', { forChildId })).thread,
    letterId: must(await sendLetter(meera.call, cousins, letter)).id,
  }
  must(await setMyTag(suresh.call, cousins, childs(child.id, 'uncle')))
  const war = await writes(arjun.call, WAR, [cousins])
  await world.settle()
  await world.tick()
  must(await dispute(arjun.call, postOf(war)))
  caseId = (await onlyCase(admins.first.call)).id
  must(await askParent(meera.call, child.id, arjun))
})
const closes = async () => must(await shutDown(admins.first.call, caseId, 'circle', 'now'))
const opens = async () => must(await openAgain(admins.second.call, caseId, 'circle'))
const says = async (...circles: TwoCircles['circle'][]) =>
  must(await becomeParent(family.arjun.call, family.child.id, circles))

async function heardBy({ call }: Someone, happens: () => Promise<unknown>): Promise<Changes> {
  await family.world.settle()
  const hears = await watches(call)
  await happens()
  await family.world.settle()
  await family.world.tick()
  return hears()
}

async function isAllThere() {
  const { suresh, cousins } = family
  expect(must(await childrenIn(suresh.call, cousins)).items).toMatchObject([{ name: 'Bujji' }])
  expect(await seesIn(suresh.call, cousins)).toEqual(expect.arrayContaining(['Her first step', 'In both']))
  expect(must(await seePost(suresh.call, made.postId))).toMatchObject({ forChild: { name: 'Bujji' } })
  expect(must(await seeThread(suresh.call, made.thread)).turns[0]).toMatchObject({ forChild: { name: 'Bujji' } })
  expect(must(await seeLetter(suresh.call, made.letterId))).toMatchObject({ forChild: { name: 'Bujji' } })
  expect(await tagSeen(family.meera.call, cousins, suresh.id)).toBe('Bujji’s uncle')
}
/** The letter stays with whoever had it, without the nickname. */
async function isNowhere() {
  const { suresh, cousins, child } = family
  expect(must(await childrenIn(suresh.call, cousins)).items).toEqual([])
  for (const id of [made.postId, made.both]) expect(await seePost(suresh.call, id)).toEqual(NOT_FOUND)
  expect(await seeThread(suresh.call, made.thread)).toEqual(NOT_FOUND)
  expect(must(await seeLetter(suresh.call, made.letterId))).not.toHaveProperty('forChild')
  expect(await tagSeen(family.meera.call, cousins, suresh.id)).toBe('uncle')
  expect(must(await seeMyTag(suresh.call, cousins)).tag).toMatchObject({ of: null })
  const all = await found(suresh.call, cousins)
  for (const what of ['Bujji', child.id, 'Her first step', 'In both']) expect(all).not.toContain(what)
}

describe('whoever is asked', () => {
  const circles = async () => must(await parentRequests(family.arjun.call)).items[0]?.circles
  it('hears of it by its name, when they were in it', async () => {
    const { circle, cousins } = family
    await closes()
    expect(await circles()).toEqual([
      { circleId: circle.id, name: 'Raman family', isClosed: false },
      { circleId: cousins.id, name: 'Cousins', isClosed: true },
    ])
  })

  it('and without its name when they weren’t', async () => {
    const { arjun, circle, cousins } = family
    must(await leaveCircle(arjun.call, cousins))
    await closes()
    expect(await circles()).toEqual([
      { circleId: circle.id, name: 'Raman family', isClosed: false },
      { circleId: cousins.id, name: null, isClosed: true },
    ])
  })
})

it('who says yes to it as well has everything there as it was once it is open', async () => {
  await closes()
  await says(family.circle, family.cousins)
  await opens()
  await isAllThere()
})

describe('who hasn’t answered for it', () => {
  beforeEach(async () => {
    await closes()
    await says(family.circle)
    await opens()
  })

  it('leaves it hidden there and nowhere else, and all of it is back with their yes', async () => {
    const { meera, arjun, appa, suresh, cousins, child } = family
    await isNowhere()
    expect((await seePost(appa.call, made.both)).ok).toBe(true)
    // In both circles, he sees it only in the one.
    expect(await seesIn(arjun.call, cousins)).not.toContain('In both')
    expect((await seePost(meera.call, made.postId)).ok).toBe(true)
    const [, there] = must(await circlesOf(meera.call, child.id)).items
    expect(there).toMatchObject({ name: 'Cousins', isAllowed: false, waitsFor: [{ name: 'Arjun' }] })
    const heard = await heardBy(suresh, async () => must(await allowChild(arjun.call, child.id, cousins)))
    expect(heard).toMatchObject({ hasNew: true })
    await isAllThere()
  })

  it('and steps back, leaves it to the other parent, and it is there again', async () => {
    const { arjun, suresh, child } = family
    const heard = await heardBy(suresh, async () => must(await stepBack(arjun.call, child.id)))
    expect(heard).toMatchObject({ hasNew: true })
    await isAllThere()
  })

  it.each(['arjun', 'meera'] as const)(
    'ends it by a no of %s, unheard, and a new yes brings nothing back',
    async (who) => {
      const { meera, arjun, suresh, cousins, child } = family
      const heard = await heardBy(suresh, async () => must(await keepChildOut(family[who].call, child.id, cousins)))
      expect(heard).toMatchObject(NOTHING)
      await isNowhere()
      for (const { call } of [meera, arjun]) must(await allowChild(call, child.id, cousins))
      expect(must(await childrenIn(suresh.call, cousins)).items).toHaveLength(1)
      expect(await seePost(suresh.call, made.postId)).toEqual(NOT_FOUND)
      expect(await seeThread(suresh.call, made.thread)).toEqual(NOT_FOUND)
      expect(must(await seeLetter(suresh.call, made.letterId))).not.toHaveProperty('forChild')
      expect(await tagSeen(meera.call, cousins, suresh.id)).toBe('uncle')
    },
  )
})
