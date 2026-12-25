import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createChild,
  letsIn,
  NOT_FOUND,
  openView,
  removeChild,
  updateChild,
  VIEW_OPEN,
  withAChild,
} from '../support/children'
import type { Household } from '../support/children'
import { newPerson, relativeIn, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { everything } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { createMemory, put, seeMemory } from '../support/memories'
import { must } from '../support/people'
import { answerTo, everythingIn } from '../support/requests'
import {
  changePost,
  createPost,
  everyPage,
  seeChildPosts,
  seeCircleTimeline,
  seePost,
  seePosts,
  seeTimeline,
  sharePost,
  writes,
} from '../support/timelines'
import type { ForChild, Post } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
let family: Household
let mine: { forChildId: string }
beforeEach(async () => {
  world = await createWorld()
  family = await withAChild(world)
  mine = { forChildId: family.child.id }
})
const forWhom = async (call: Someone['call'], postId: string) => must(await seePost(call, postId)).forChild
const OTHERS_SEE: ForChild = { name: 'Kuttima' }

describe('a post for a child', () => {
  it('is the adult’s own, and says the nickname to whoever sees it, and the id to the adult alone', async () => {
    const { arjun, meera, circle, child } = family
    const own = must(await createPost(meera.call, { text: 'My first drawing', circleIds: [circle.id], ...mine }))
    expect(own).toMatchObject({ author: { personId: meera.id, name: 'Meera' }, changed: false })
    expect(own.forChild).toEqual({ name: 'Kuttima', childId: child.id })

    const { items } = must(await seeTimeline(arjun.call))
    const seen = [
      must(await seePost(arjun.call, own.id)),
      items.find(({ kind }) => kind === 'post')?.post,
      must(await seeCircleTimeline(arjun.call, circle)).items.find(({ kind }) => kind === 'post')?.post,
    ]
    for (const post of seen) expect(post?.forChild).toEqual(OTHERS_SEE)
    expect(items.find(({ kind }) => kind === 'post')?.from).toEqual({ personId: meera.id, name: 'Meera' })
    // In quotes, because "4-6" can also be a part of somebody's id.
    for (const secret of [child.id, child.ageBand]) {
      expect(JSON.stringify([seen, items])).not.toContain(JSON.stringify(secret))
    }

    const hers = [must(await seePosts(meera.call)).items[0], must(await seeTimeline(meera.call)).items[0]?.post]
    for (const post of hers) expect(post).toEqual(own)
  })

  it('goes to any circle where its adult allows the child, and nobody else hears of the child', async () => {
    const { arjun, meera, circle } = family
    const cousins = must(await startAlone(meera.call, 'Cousins'))
    const kavya = await relativeIn(world, cousins, 'Kavya')
    await letsIn(meera.call, family.child.id, cousins)
    const postId = await writes(meera.call, 'A drawing for both', [cousins], mine)
    expect(await forWhom(kavya.call, postId)).toEqual(OTHERS_SEE)
    expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
    must(await sharePost(meera.call, postId, circle))
    expect(await forWhom(arjun.call, postId)).toEqual(OTHERS_SEE)
  })

  it('tells nobody anything while it is private', async () => {
    const { arjun, meera, circle, child } = family
    const postId = await writes(meera.call, 'Only for me', [], mine)
    expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
    const seen = [
      must(await seeTimeline(arjun.call)),
      must(await seeCircleTimeline(arjun.call, circle)),
      must(await arjun.call('seeCircle', { circleId: circle.id })),
    ]
    for (const secret of [child.id, child.name]) expect(JSON.stringify(seen)).not.toContain(secret)
  })

  it('shows the nickname the child has now', async () => {
    const { arjun, meera, circle, child } = family
    const postId = await writes(meera.call, 'Look', [circle], mine)
    must(await updateChild(meera.call, child.id, { name: 'Ammu', ageBand: '7-9' }))
    expect(await forWhom(arjun.call, postId)).toEqual({ name: 'Ammu' })
    expect(await forWhom(meera.call, postId)).toEqual({ name: 'Ammu', childId: child.id })
  })

  it('says it inside a memory too, whoever’s memory it is', async () => {
    const { arjun, meera, circle } = family
    const postId = await writes(meera.call, 'The beach', [circle], mine)
    const memory = { title: 'Summer', things: [put('post', postId)], circleIds: [circle.id] }
    const { id } = must(await createMemory(arjun.call, memory))
    expect(must(await seeMemory(arjun.call, id)).things[0]?.post?.forChild).toEqual(OTHERS_SEE)
    const hers = must(await seeMemory(meera.call, id)).things[0]?.post?.forChild
    expect(hers).toEqual({ name: 'Kuttima', childId: family.child.id })
  })

  it('says nothing of a child when it is for nobody in particular', async () => {
    const { arjun, meera, circle } = family
    const postId = await writes(meera.call, 'Rain', [circle])
    must(await createPost(meera.call, { text: 'For her', circleIds: [circle.id], ...mine }))
    for (const { call } of [arjun, meera]) expect(must(await seePost(call, postId))).not.toHaveProperty('forChild')
  })

  it('cannot be made on a phone in the child’s own hand', async () => {
    const { meera, child, circle } = family
    must(await openView(meera.call, child.id))
    const post = { text: 'Me!', circleIds: [circle.id], ...mine }
    expect(await createPost(meera.call, post)).toEqual(VIEW_OPEN)
    expect(await seeChildPosts(meera.call, child.id)).toEqual(VIEW_OPEN)
  })
})

describe('somebody else’s child', () => {
  it('cannot be named, sounds just like one that never was, and nothing is made or used up', async () => {
    const { arjun, meera, circle, child } = family
    const gone = must(await createChild(arjun.call, circle))
    must(await removeChild(arjun.call, gone.id))
    const picture = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
    const postId = await writes(arjun.call, 'Rain', [circle])
    const post = { text: 'Look', mediaIds: [picture], happened: null, circleIds: [circle.id] }
    const before = await everything(world)

    const hears = async (forChildId: string) => [
      await everythingIn(await answerTo(world, arjun.call, 'createPost', { ...post, forChildId })),
      await everythingIn(await answerTo(world, arjun.call, 'changePost', { postId, text: 'Snow', forChildId })),
    ]
    const never = await hears(crypto.randomUUID())
    expect(never).toMatchObject([{ status: 404 }, { status: 404 }])
    expect(await hears(child.id)).toEqual(never)
    expect(await hears(gone.id)).toEqual(never)
    expect(await everything(world)).toEqual(before)
    must(await createPost(arjun.call, post))
    expect(must(await seeChildPosts(meera.call, child.id)).items).toEqual([])
  })
})

describe('changing whose it is', () => {
  it('puts the child on and takes them off, and leaves all else alone, with what is not named', async () => {
    const { arjun, meera, circle, child } = family
    const postId = await writes(meera.call, 'A drawing', [circle], { happened: { year: 2020 } })
    const before = must(await seePost(meera.call, postId))
    const own = { ...before, forChild: { name: 'Kuttima', childId: child.id } }
    // Its words and its date are what they were.
    expect(must(await changePost(meera.call, postId, mine))).toEqual(own)
    expect(await forWhom(arjun.call, postId)).toEqual(OTHERS_SEE)
    expect(must(await changePost(meera.call, postId, { text: 'Her drawing' }))).toEqual({
      ...own,
      text: 'Her drawing',
      changed: true,
    })
    expect(must(await changePost(meera.call, postId, { forChildId: null }))).not.toHaveProperty('forChild')
    expect(must(await seePost(arjun.call, postId))).not.toHaveProperty('forChild')
    expect(must(await seeChildPosts(meera.call, child.id)).items).toEqual([])
  })

  it('is for whoever wrote it only, and another child of hers can take the place', async () => {
    const { arjun, meera, circle } = family
    const postId = await writes(meera.call, 'A drawing', [circle], mine)
    const his = must(await createChild(arjun.call, circle, { name: 'Bujji', ageBand: '0-3', iAmTheirGuardian: true }))
    for (const forChildId of [null, his.id]) {
      expect(await changePost(arjun.call, postId, { forChildId })).toEqual(NOT_FOUND)
    }
    expect(await forWhom(arjun.call, postId)).toEqual(OTHERS_SEE)
    const other = must(
      await createChild(meera.call, circle, { name: 'Thambi', ageBand: '0-3', iAmTheirGuardian: true }),
    )
    must(await changePost(meera.call, postId, { forChildId: other.id }))
    expect(await forWhom(arjun.call, postId)).toEqual({ name: 'Thambi' })
  })
})

describe('everything posted for one child', () => {
  it('is found by their adult alone, in pages, the newest first, the private ones too', async () => {
    const { arjun, meera, circle, child } = family
    await writes(meera.call, 'One', [circle], mine)
    await writes(meera.call, 'Not for her', [circle])
    await writes(meera.call, 'Two', [], mine)
    const later = await writes(meera.call, 'Three', [])
    must(await changePost(meera.call, later, mine))
    const other = must(await createChild(meera.call, circle))
    await writes(meera.call, 'For the other', [circle], { forChildId: other.id })

    const pages = await everyPage((paging) => seeChildPosts(meera.call, child.id, paging) as never, { limit: 1 })
    const found = pages.flatMap(({ items }) => items as unknown as Post[])
    expect(found.map(({ text }) => text)).toEqual(['Three', 'Two', 'One'])
    for (const post of found) expect(post).toEqual(must(await seePost(meera.call, post.id)))

    // Where one list goes on is nowhere in another.
    const before = must(await seeChildPosts(meera.call, child.id, { limit: 1 })).next ?? ''
    for (const wrong of [seePosts(meera.call, { before }), seeChildPosts(meera.call, other.id, { before })]) {
      expect(await wrong).toEqual({ ok: false, error: 'invalid_request' })
    }

    const { call: stranger } = await newPerson(world, 'Suresh')
    for (const call of [arjun.call, stranger]) {
      for (const id of [child.id, crypto.randomUUID()]) expect(await seeChildPosts(call, id)).toEqual(NOT_FOUND)
    }
    expect(await seeChildPosts(world.browser(), child.id)).toEqual({ ok: false, error: 'sign_in_required' })
  })
})
