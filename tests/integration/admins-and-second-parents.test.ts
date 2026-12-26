import { beforeEach, describe, expect, it, vi } from 'vitest'
import { watches } from '../support/calm'
import { leaveCircle } from '../support/circles'
import type { Someone } from '../support/circles'
import {
  allowChild,
  askParent,
  becomeParent,
  bothParents,
  childrenIn,
  circlesOf,
  keepChildOut,
  parentRequests,
  seeParents,
  stepBack,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import {
  decide,
  dispute,
  NOT_FOUND,
  onlyCase,
  openAgain,
  postOf,
  report,
  shutDown,
  startAdmin,
  twoAdmins,
  WAR,
} from '../support/safety'
import { childs, seeMyTag, setMyTag, tagSeen } from '../support/tags'
import { seePost, writes } from '../support/timelines'

/** SPEC 30.8 to 30.12, for whatever an admin closes or decides (stage 22). */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 })

let family: TwoCircles
let first: Someone
let second: Someone
beforeEach(async () => {
  family = await twoCircles()
  ;({ first, second } = await twoAdmins(family.world))
})

type Home = TwoCircles['circle']

/** By Meera, for her child. */
async function drawing(circles: Home[], text = 'Her drawing'): Promise<string> {
  const id = await writes(family.meera.call, text, circles, { forChildId: family.child.id })
  await family.world.settle()
  return id
}
/** Something by Arjun in this circle, for which an admin can close it or him. */
async function caseIn(home: Home): Promise<string> {
  const id = await writes(family.arjun.call, WAR, [home])
  await family.world.settle()
  must(await dispute(family.arjun.call, postOf(id)))
  return (await onlyCase(first.call)).id
}
const namesIn = async (by: Someone, home: Home) => must(await childrenIn(by.call, home)).items.map(({ name }) => name)
const listed = async (by: Someone) => must(await circlesOf(by.call, family.child.id)).items.map(({ name }) => name)

describe('a circle that is closed for now', () => {
  let postId: string
  let caseId: string
  beforeEach(async () => {
    const { arjun, circle, cousins, child } = family
    await bothParents(family, [circle, cousins])
    must(await setMyTag(arjun.call, cousins, childs(child.id, 'dad')))
    postId = await drawing([cousins])
    caseId = await caseIn(cousins)
    must(await shutDown(first.call, caseId, 'circle', 'now'))
  })
  const back = async () => {
    must(await openAgain(second.call, caseId, 'circle'))
  }

  it('shows nobody the child, nor a parent its name, and has it all once it is open', async () => {
    const { suresh, meera, arjun, cousins } = family
    const hears = await watches(suresh.call)
    for (const { call } of [suresh, meera]) expect(await childrenIn(call, cousins)).toEqual(NOT_FOUND)
    expect(await listed(meera)).toEqual(['Raman family'])
    await back()
    expect(await hears()).toMatchObject({ hasNew: true })
    expect(await namesIn(suresh, cousins)).toEqual(['Bujji'])
    expect(await tagSeen(suresh.call, cousins, arjun.id)).toBe('Bujji’s dad')
    expect(must(await seePost(suresh.call, postId))).toMatchObject({ forChild: { name: 'Bujji' } })
    expect(await listed(meera)).toEqual(['Raman family', 'Cousins'])
  })

  it('loses nothing when a parent leaves another one meanwhile', async () => {
    const { suresh, arjun, circle, cousins } = family
    must(await leaveCircle(arjun.call, circle))
    await back()
    expect(await namesIn(suresh, cousins)).toEqual(['Bujji'])
    expect(must(await seePost(suresh.call, postId))).toMatchObject({ forChild: { name: 'Bujji' } })
  })

  it('has the child also after one parent stepped back meanwhile, for the other', async () => {
    const { suresh, arjun, cousins, child } = family
    must(await stepBack(arjun.call, child.id))
    await back()
    expect(await namesIn(suresh, cousins)).toEqual(['Bujji'])
    expect(must(await seePost(suresh.call, postId))).toMatchObject({ forChild: { name: 'Bujji' } })
  })

  it('takes a no all the same, and that stays', async () => {
    const { suresh, arjun, cousins, child } = family
    must(await keepChildOut(arjun.call, child.id, cousins))
    expect(await allowChild(arjun.call, child.id, cousins)).toEqual(NOT_FOUND)
    await back()
    expect(await namesIn(suresh, cousins)).toEqual([])
    expect(await seePost(suresh.call, postId)).toEqual(NOT_FOUND)
  })
})

it('whoever is asked to be a parent isn’t told of a circle that is closed, and says no yes to it', async () => {
  const { meera, arjun, suresh, circle, cousins, child } = family
  for (const home of [circle, cousins]) must(await allowChild(meera.call, child.id, home))
  const caseId = await caseIn(cousins)
  must(await askParent(meera.call, child.id, arjun))
  must(await shutDown(first.call, caseId, 'circle', 'now'))
  const [asked] = must(await parentRequests(arjun.call)).items
  expect(asked?.circles.map(({ name }) => name)).toEqual(['Raman family'])
  must(await becomeParent(arjun.call, child.id, [circle]))
  must(await openAgain(second.call, caseId, 'circle'))
  expect(await namesIn(suresh, cousins)).toEqual([])
})

it('an account that is closed for now keeps its yes and its tag, and the other parent can still say no', async () => {
  const { meera, arjun, suresh, circle, cousins, child } = family
  await bothParents(family, [circle, cousins])
  must(await setMyTag(arjun.call, cousins, childs(child.id, 'dad')))
  const caseId = await caseIn(cousins)
  const hears = await watches(arjun.call)
  must(await shutDown(first.call, caseId, 'account', 'now'))
  expect((await seeMyTag(arjun.call, cousins)).ok).toBe(false)
  must(await keepChildOut(meera.call, child.id, circle))
  expect(await namesIn(meera, circle)).toEqual([])
  expect(await namesIn(suresh, cousins)).toEqual(['Bujji'])
  must(await openAgain(second.call, caseId, 'account'))
  expect(await hears()).toMatchObject({ startAnew: true })
  expect(must(await seeParents(arjun.call, child.id)).items).toHaveLength(2)
  expect(await tagSeen(suresh.call, cousins, arjun.id)).toBe('Bujji’s dad')
})

describe('what was made for a child', () => {
  const disputed = async (home: Home) => {
    must(await dispute(family.meera.call, postOf(await drawing([home], WAR))))
  }
  const asAdmin = async ({ id, call }: Someone) => {
    family.world.change({ admins: [first.id, id] })
    must(await startAdmin(call))
  }

  it('is for no parent to decide about, also one who said yes later', async () => {
    const { arjun, meera, circle, child } = family
    must(await allowChild(meera.call, child.id, circle))
    await disputed(circle)
    await asAdmin(arjun)
    expect(await onlyCase(arjun.call)).toMatchObject({ mayDecide: true })
    must(await askParent(meera.call, child.id, arjun))
    must(await becomeParent(arjun.call, child.id, [circle]))
    const { id, mayDecide } = await onlyCase(arjun.call)
    expect(mayDecide).toBe(false)
    expect(await decide(arjun.call, id, 'open')).toEqual({ ok: false, error: 'not_yours_to_decide' })
  })

  it('nor for one who was a parent when it came to the admins', async () => {
    const { arjun, circle, child } = family
    await bothParents(family, [circle])
    await disputed(circle)
    await asAdmin(arjun)
    expect(await onlyCase(arjun.call)).toMatchObject({ mayDecide: false })
    must(await stepBack(arjun.call, child.id))
    expect(await onlyCase(arjun.call)).toMatchObject({ mayDecide: false })
  })

  it('and was reported comes back to no circle that the child was kept out of meanwhile', async () => {
    const { world, arjun, meera, suresh, circle, cousins, child } = family
    for (const home of [circle, cousins]) must(await allowChild(meera.call, child.id, home))
    const id = await drawing([circle, cousins])
    must(await report(suresh.call, postOf(id), 'child_sexual'))
    must(await keepChildOut(meera.call, child.id, cousins))
    const hears = await watches(suresh.call)
    must(await decide(first.call, (await onlyCase(first.call)).id, 'open'))
    await world.settle()
    expect(await hears()).toMatchObject({ startAnew: false, gone: [], hasNew: false })
    expect(await seePost(suresh.call, id)).toEqual(NOT_FOUND)
    // Where the child still is, it is open again.
    expect(must(await seePost(meera.call, id))).not.toHaveProperty('check')
    expect((await seePost(arjun.call, id)).ok).toBe(true)
  })
})
