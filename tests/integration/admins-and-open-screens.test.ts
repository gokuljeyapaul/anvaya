import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily, drops, NOTHING, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { createChild } from '../support/children'
import { PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks, tells } from '../support/conversations'
import { seeLetter, sendLetter } from '../support/letters'
import { seeMedia } from '../support/media'
import { connects, opensLine } from '../support/live-line'
import { createMemory, seeMemory, shareMemory } from '../support/memories'
import { must } from '../support/people'
import {
  casesOf,
  decide,
  dispute,
  disputedPost,
  NOT_FOUND,
  onlyCase,
  openAgain,
  picturePost,
  postOf,
  report,
  seeCase,
  shutDown,
  startAdmin,
  takeOrder,
  twoAdmins,
  WAR,
} from '../support/safety'
import { seePost, sharePost, writes } from '../support/timelines'

/** SPEC 27.10, 27.11 and 27.14, for whatever an admin decides (stage 22). */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 })

let family: CalmFamily
let first: Someone
let second: Someone
beforeEach(async () => {
  family = await calmFamily()
  ;({ first, second } = await twoAdmins(family.world))
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const plays = async (url: string) => (await family.world.files.open(url)) !== null
async function opened(by: Someone, mediaId: string): Promise<string> {
  const { url } = must(await seeMedia(by.call, mediaId))
  expect(url).not.toBeNull()
  return url ?? ''
}

describe('what an admin closes goes from open screens, with its links', () => {
  it('a post that an order is about', async () => {
    const { world, meera } = family
    const { mediaId, postId } = await picturePost(family, 'sea')
    await world.settle()
    const link = await opened(meera, mediaId)
    const hears = await watches(meera.call)
    must(await takeOrder(first.call, postOf(postId)))
    expect(await hears()).toMatchObject({ startAnew: false, gone: [{ kind: 'post', id: postId }] })
    await world.settle()
    expect(await plays(link)).toBe(false)
    expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
  })

  it('the same picture in another post, once an order was about the first', async () => {
    const { world, arjun, meera } = family
    const { postId } = await picturePost(family, 'sea')
    const copy = await picturePost(family, 'sea', arjun)
    await world.settle()
    const link = await opened(meera, copy.mediaId)
    const hears = await watches(meera.call)
    must(await takeOrder(first.call, postOf(postId)))
    await world.settle()
    expect(drops(await hears(), copy.postId)).toBe(true)
    expect(await plays(link)).toBe(false)
  })

  const made: Record<string, () => Promise<{ kind: string; id: string }>> = {
    'a letter': async () => {
      const { arjun, meera, circle } = family
      const sent = await sendLetter(arjun.call, circle, { to: { personId: meera.id }, text: 'Hello', sendAs: 'now' })
      return { kind: 'letter', id: must(sent).id }
    },
    'a memory': async () => {
      const { arjun, circle } = family
      const { id } = must(await createMemory(arjun.call, { title: 'Summer', circleIds: [circle.id] }))
      return { kind: 'memory', id }
    },
    'a story': async () => {
      const { arjun, appa, circle } = family
      return { kind: 'turn', id: await tells(appa, arjun, await asks(arjun, circle, appa)) }
    },
  }
  it.each(Object.keys(made))('%s that an order is about', async (name) => {
    const { world, meera } = family
    const what = (await made[name]?.()) ?? { kind: '', id: '' }
    await world.settle()
    const hears = await watches(meera.call)
    must(await takeOrder(first.call, what as never))
    expect((await hears()).gone).toContainEqual(what)
  })

  it('a name that an order is about', async () => {
    const { arjun, meera } = family
    const hears = await watches(meera.call)
    must(await takeOrder(first.call, { kind: 'person', id: arjun.id }))
    expect(await hears()).toMatchObject({ startAnew: true })
  })

  it('what one admin let through, when somebody else says that it is about a child', async () => {
    const { world, meera, appa } = family
    const postId = await disputedPost(family)
    const { id } = await onlyCase(first.call)
    must(await decide(first.call, id, 'open'))
    await world.settle()
    const hears = await watches(meera.call)
    must(await report(appa.call, postOf(postId), 'child_sexual'))
    await world.settle()
    expect((await hears()).gone).toContainEqual(postOf(postId))
  })

  it('and what was let through and is closed by an admin after all', async () => {
    const { world, meera, appa } = family
    const postId = await disputedPost(family)
    const { id } = await onlyCase(first.call)
    must(await decide(first.call, id, 'open'))
    await world.settle()
    must(await report(appa.call, postOf(postId), 'child_sexual'))
    must(await decide(second.call, id, 'open'))
    // The same person says so once more, which only makes it wait for an admin.
    await world.settle()
    expect(must(await seePost(meera.call, postId)).id).toBe(postId)
    must(await seeCase(first.call, id))
    const hears = await watches(meera.call)
    must(await decide(first.call, id, 'closed'))
    expect((await hears()).gone).toContainEqual(postOf(postId))
    expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
  })
})

describe('what an admin lets through is new on open screens', () => {
  it('a post', async () => {
    const { meera } = family
    const postId = await disputedPost(family)
    const hears = await watches(meera.call)
    const { id } = await onlyCase(first.call)
    must(await decide(first.call, id, 'open'))
    expect(await hears()).toMatchObject({ startAnew: false, gone: [], hasNew: true })
    expect(must(await seePost(meera.call, postId)).id).toBe(postId)
  })

  it('but not while it still waits', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, WAR)
    must(await sharePost(arjun.call, postId, circle))
    await world.settle()
    must(await dispute(arjun.call, postOf(postId)))
    await world.settle()
    const hears = await watches(meera.call)
    const { id } = await onlyCase(first.call)
    must(await decide(first.call, id, 'open'))
    await world.settle()
    expect(await hears()).toMatchObject(NOTHING)
    expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
    await waitIsOver(world)
    expect(await hears()).toMatchObject({ hasNew: true })
    expect(must(await seePost(meera.call, postId)).id).toBe(postId)
  })

  it('and what is kept closed says nothing', async () => {
    const { meera } = family
    await disputedPost(family)
    const hears = await watches(meera.call)
    const { id } = await onlyCase(first.call)
    must(await decide(first.call, id, 'closed'))
    expect(await hears()).toMatchObject(NOTHING)
  })
})

describe('closing for now', () => {
  it('a circle goes from the screens of everybody in it, with every link, and is new when it opens again', async () => {
    const { world, meera, appa } = family
    const { mediaId } = await picturePost(family, 'sea')
    await world.settle()
    const links = [await opened(meera, mediaId), await opened(appa, mediaId)]
    await disputedPost(family)
    const { id } = await onlyCase(first.call)
    const hears = await watches(meera.call)
    must(await shutDown(first.call, id, 'circle', 'now'))
    expect(await hears()).toMatchObject({ startAnew: true })
    await world.settle()
    for (const link of links) expect(await plays(link)).toBe(false)
    must(await openAgain(second.call, id, 'circle'))
    expect(await hears()).toMatchObject({ startAnew: false, hasNew: true })
  })

  it('an account loses the links it holds, and what it is told once it opens again is to start anew', async () => {
    const { world, arjun, meera } = family
    const { mediaId } = await picturePost(family, 'sea', meera)
    await world.settle()
    const theirs = await opened(arjun, mediaId)
    const hears = await watches(arjun.call)
    await disputedPost(family)
    const [found] = await casesOf(first.call)
    must(await shutDown(first.call, found?.id ?? '', 'account', 'now'))
    await world.settle()
    expect(await plays(theirs)).toBe(false)
    must(await openAgain(second.call, found?.id ?? '', 'account'))
    // The phone still shows what was there before, but has to sign in anew.
    must(await arjun.call('signIn', { email: 'arjun@example.com', password: PASSWORD }))
    expect(await hears()).toMatchObject({ startAnew: true })
  })
})

/** Each is shared by Arjun, and waits when it is made. Gives back whether Meera has it. */
const WAITS: Record<string, () => Promise<() => Promise<boolean>>> = {
  'a post': async () => {
    const { arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    return async () => (await seePost(meera.call, postId)).ok
  },
  'a memory': async () => {
    const { arjun, meera, circle } = family
    const { id } = must(await createMemory(arjun.call, { title: 'Summer' }))
    must(await shareMemory(arjun.call, id, circle))
    return async () => (await seeMemory(meera.call, id)).ok
  },
  'a letter for a child': async () => {
    const { arjun, meera, circle } = family
    const { id: forChildId } = must(await createChild(arjun.call, circle))
    const letter = { to: { personId: meera.id }, text: 'Hello', sendAs: 'now', forChildId }
    const { id } = must(await sendLetter(arjun.call, circle, letter))
    return async () => (await seeLetter(meera.call, id)).ok
  },
  'a question for a child': async () => {
    const { arjun, meera, circle } = family
    const { id: forChildId } = must(await createChild(arjun.call, circle))
    const thread = await asks(arjun, circle, meera, 'Why is the sea salty?', forChildId)
    return async () => (await meera.call('seeThread', { threadId: thread.id })).ok
  },
}

describe('what still waits when an admin closes the account of whoever shared it', () => {
  it.each(Object.keys(WAITS))('%s opens for nobody, and waits anew once the account is open again', async (name) => {
    const { world, meera } = family
    const hasIt = await WAITS[name]?.()
    if (!hasIt) throw new Error('Nothing was shared')
    await disputedPost(family)
    await world.settle()
    const { id } = await onlyCase(first.call)
    must(await shutDown(first.call, id, 'account', 'now'))
    await waitIsOver(world)
    const hears = await watches(meera.call)
    await waitIsOver(world)
    expect(await hasIt()).toBe(false)
    expect(await hears()).toMatchObject(NOTHING)

    must(await startAdmin(second.call))
    must(await openAgain(second.call, id, 'account'))
    await world.tick()
    expect(await hasIt()).toBe(false)
    expect(await hears()).toMatchObject(NOTHING)
    await waitIsOver(world)
    expect(await hasIt()).toBe(true)
    expect(await hears()).toMatchObject({ hasNew: true })
  })

  it('and what others could read already stays', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'Our news', [circle])
    await world.settle()
    await disputedPost(family)
    const { id } = await onlyCase(first.call)
    const hears = await watches(meera.call)
    must(await shutDown(first.call, id, 'account', 'now'))
    expect(await hears()).toMatchObject(NOTHING)
    expect(must(await seePost(meera.call, postId)).id).toBe(postId)
  })
})

it('an account that an admin closes has no live line any more, and gets none', async () => {
  const { world, arjun, meera } = family
  const [his, hers] = [await opensLine(world, arjun.call), await opensLine(world, meera.call)]
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await shutDown(first.call, id, 'account', 'now'))
  expect([his.isOpen, hers.isOpen]).toEqual([false, true])
  expect((await connects(world, arjun.call)).line).toBeNull()
})
