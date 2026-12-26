import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily, NOTHING, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { leaveCircle, relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import {
  casesOf,
  decide,
  dispute,
  DOUBTFUL,
  lookAt,
  NOT_FOUND,
  onlyCase,
  openAgain,
  report,
  shutDown,
  takeOrder,
  twoAdmins,
} from '../support/safety'
import { removeMyTag, seeMyTag, setMyTag, tagSeen, takeOutTag } from '../support/tags'
import type { Tag } from '../support/tags'
import { joins } from '../support/timelines'

/** SPEC 30.6, with what stage 22 says of admins, and 27.11 for open screens. */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 })

const BAD = `Chotu ${DOUBTFUL}`
const UNCLE = { of: null, what: 'uncle' }

let family: CalmFamily
/** She only looks. */
let kavya: Someone
let first: Someone
let second: Someone
beforeEach(async () => {
  family = await calmFamily()
  kavya = await relativeIn(family.world, family.circle, 'Kavya')
  ;({ first, second } = await twoAdmins(family.world))
})

const mine = async () => must(await seeMyTag(family.arjun.call, family.circle)).tag
const says = async (words: string): Promise<Tag> => {
  must(await setMyTag(family.arjun.call, family.circle, { words }))
  await family.world.settle()
  const tag = await mine()
  if (!tag) throw new Error('There is no tag')
  return tag
}
const seen = (by = kavya) => tagSeen(by.call, family.circle, family.arjun.id)
const tagOf = ({ id }: Tag) => ({ kind: 'tag', id }) as never

/** Every way in which words go, and could be said again. */
const GOES: Record<string, () => Promise<void>> = {
  'taken away': async () => {
    must(await removeMyTag(family.arjun.call, family.circle))
  },
  'followed by whose they are': async () => {
    must(await setMyTag(family.arjun.call, family.circle, UNCLE))
    expect(await seen()).toBe('uncle')
    // Also for whoever reported the words: these are others.
    expect(await seen(family.meera)).toBe('uncle')
  },
  'followed by whose they are, which a core member takes out': async () => {
    must(await setMyTag(family.arjun.call, family.circle, UNCLE))
    must(await takeOutTag(family.meera.call, family.circle, family.arjun.id))
    expect(await takeOutTag(family.meera.call, family.circle, family.arjun.id)).toEqual(NOT_FOUND)
  },
  'gone because they left, until they are back': async () => {
    must(await leaveCircle(family.arjun.call, family.circle))
    await joins(family.world, family.circle, family.arjun)
  },
}
const goes = async (way: string) => {
  await GOES[way]?.()
  expect((await mine())?.words).toBeUndefined()
}

describe.each(Object.keys(GOES))('words that are %s', (way) => {
  it('stay closed when two reported them, and others are fine', async () => {
    const { meera, appa } = family
    const tag = await says('Chotu')
    for (const { call } of [meera, appa]) must(await report(call, tagOf(tag), 'other'))
    expect(await seen()).toBeNull()
    await goes(way)
    expect(await says('Chotu')).toMatchObject({ words: 'Chotu', check: { status: 'held' } })
    expect(await seen()).toBeNull()
    await says('Our Chotu')
    expect(await seen()).toBe('Our Chotu')
  })

  it('stay closed when an admin closed them, however often they are said', async () => {
    const tag = await says('Chotu')
    for (const { call } of [family.meera, family.appa]) must(await report(call, tagOf(tag), 'other'))
    must(await dispute(family.arjun.call, tagOf(tag)))
    must(await decide(first.call, (await onlyCase(first.call)).id, 'closed'))
    for (let time = 0; time < 2; time++) {
      await goes(way)
      expect(await says('Chotu')).toMatchObject({ check: { status: 'held' } })
      expect(await seen()).toBeNull()
    }
  })

  it('are let through again when an admin let them through', async () => {
    must(await dispute(family.arjun.call, tagOf(await says(BAD))))
    must(await decide(first.call, (await onlyCase(first.call)).id, 'open'))
    await family.world.settle()
    expect(await seen()).toBe(BAD)
    await goes(way)
    expect(await says(BAD)).not.toHaveProperty('check')
    expect(await seen()).toBe(BAD)
  })

  it('are for an admin alone to open when an order is about them', async () => {
    const { id } = must(await takeOrder(first.call, tagOf(await says('Chotu'))))
    await goes(way)
    for (const words of ['Chotu', 'Our Chotu']) {
      expect(await says(words)).toMatchObject({ check: { status: 'held' } })
      expect(await seen()).toBeNull()
    }
    must(await decide(first.call, id, 'open'))
    await family.world.settle()
    expect(await seen()).toBe('Our Chotu')
  })
})

describe('an admin', () => {
  it('sees the words and nothing of whom, and no case about words that went', async () => {
    must(await dispute(family.arjun.call, tagOf(await says(BAD))))
    const waits = await onlyCase(first.call)
    expect(waits).toMatchObject({ kind: 'tag', why: 'disputed', mayDecide: true, inYourCircle: false })
    expect(must(await lookAt(first.call, waits.id))).toEqual({ words: BAD, files: [], earlier: [] })
    must(await removeMyTag(family.arjun.call, family.circle))
    expect(await casesOf(first.call)).toEqual([])
    expect(await lookAt(first.call, waits.id)).toEqual(NOT_FOUND)
    expect(await decide(first.call, waits.id, 'open')).toEqual(NOT_FOUND)
    expect(await seen()).toBeNull()
  })

  it('changes the open screens of that circle, and no others', async () => {
    const tag = await says('Chotu')
    const [there, elsewhere] = [await watches(kavya.call), await watches(first.call)]
    const { id } = must(await takeOrder(first.call, tagOf(tag)))
    expect(await there()).toMatchObject({ startAnew: true })
    expect(await seen()).toBeNull()
    must(await decide(second.call, id, 'open'))
    await family.world.settle()
    expect(await there()).toMatchObject({ startAnew: false, hasNew: true })
    expect(await seen()).toBe('Chotu')
    must(await removeMyTag(family.arjun.call, family.circle))
    expect(await there()).toMatchObject({ startAnew: true })
    must(await removeMyTag(family.arjun.call, family.circle))
    expect(await there()).toMatchObject(NOTHING)
    expect(await elsewhere()).toMatchObject(NOTHING)
  })

  it('closes the circle of a tag for now, and nothing that others say there is lost', async () => {
    const { arjun, circle } = family
    must(await setMyTag(kavya.call, circle, UNCLE))
    must(await dispute(arjun.call, tagOf(await says(BAD))))
    const { id } = await onlyCase(first.call)
    const hears = await watches(kavya.call)
    must(await shutDown(first.call, id, 'circle', 'now'))
    expect(await hears()).toMatchObject({ startAnew: true })
    for (const no of [seeMyTag, removeMyTag]) expect(await no(kavya.call, circle)).toEqual(NOT_FOUND)
    expect(await setMyTag(kavya.call, circle, { words: 'Me' })).toEqual(NOT_FOUND)
    must(await openAgain(second.call, id, 'circle'))
    expect(await hears()).toMatchObject({ hasNew: true })
    expect(await tagSeen(arjun.call, circle, kavya.id)).toBe('uncle')
  })

  it('and somebody who reported words that went says no more of them, but can take it back', async () => {
    const { meera, arjun, circle } = family
    const tag = await says('Chotu')
    const { id } = must(await report(meera.call, tagOf(tag), 'other'))
    must(await removeMyTag(arjun.call, circle))
    expect(await report(meera.call, tagOf(tag), 'child_sexual')).toEqual(NOT_FOUND)
    must(await meera.call('takeBackReport', { reportId: id }))
    await says('Chotu')
    expect(await seen(meera)).toBe('Chotu')
  })
})
