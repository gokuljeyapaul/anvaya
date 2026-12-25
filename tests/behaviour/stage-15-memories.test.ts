import { beforeEach, describe, expect, it } from 'vitest'
import type { Family } from '../support/family'
import { aFamily } from '../support/family'
import { jpeg } from '../support/made/jpeg'
import { seeMedia, sends } from '../support/media'
import { changeMemory, createMemory, put, putsIn, seeMemory, shareMemory } from '../support/memories'
import { must } from '../support/people'
import { deletePost, seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }

describe('15. Memories', () => {
  let world: World
  let family: Family
  beforeEach(async () => {
    world = await createWorld()
    family = await aFamily(world)
  })
  const picture = () => sends(world, family.arjun, jpeg(), { contentType: 'image/jpeg' })

  it('15.1 A memory starts private, and its owner chooses which circles see it.', async () => {
    const { arjun, appa, meera, circle, cousins } = family
    const { id, circles } = must(await createMemory(arjun, { title: 'Summer' }))
    expect(circles).toEqual([])
    for (const call of [appa, meera.call]) expect(await seeMemory(call, id)).toEqual(HIDDEN)
    must(await shareMemory(arjun, id, cousins))
    must(await seeMemory(meera.call, id))
    expect(await seeMemory(appa, id)).toEqual(HIDDEN)
    must(await shareMemory(arjun, id, circle))
    must(await seeMemory(appa, id))
  })

  it("15.2 Sharing a memory never shares something its owner couldn't share by itself.", async () => {
    const { arjun, appa, meera, circle, cousins } = family
    const postId = await writes(meera.call, 'Only for the cousins', [cousins])
    const memory = { title: 'Summer', things: [put('post', postId)], circleIds: [circle.id] }
    const { id } = must(await createMemory(arjun, memory))
    expect(must(await seeMemory(appa, id))).toMatchObject({ things: [], someForOthers: true })
    expect(await seePost(appa, postId)).toEqual(HIDDEN)
    expect(putsIn(must(await seeMemory(meera.call, id)))).toEqual([put('post', postId)])
  })

  it('15.3 If something in it is deleted, it disappears from the memory too.', async () => {
    const { arjun, appa, meera, circle, postId, storyId } = family
    const things = [put('post', postId), put('turn', storyId)]
    const { id } = must(await createMemory(arjun, { title: 'Summer', things, circleIds: [circle.id] }))
    must(await deletePost(meera.call, postId))
    must(await appa('deleteTurn', { turnId: storyId }))
    for (const call of [arjun, appa]) {
      expect(must(await seeMemory(call, id))).toMatchObject({ things: [], someForOthers: false })
    }
  })

  it('15.4 Whoever changes a memory on two phones never loses a picture without meaning it. The phone that is behind has to look again first.', async () => {
    const { arjun } = family
    const [old, added] = [put('media', await picture()), put('media', await picture())]
    const seen = must(await createMemory(arjun, { title: 'Summer', things: [old] }))
    must(await changeMemory(arjun, seen.id, { title: 'Summer', things: [old, added] }))
    const { changedAt } = seen
    const behind = { title: 'Our summer', things: [old], changedAt }
    expect(await changeMemory(arjun, seen.id, behind)).toEqual({ ok: false, error: 'look_again' })
    expect(putsIn(must(await seeMemory(arjun, seen.id)))).toEqual([old, added])
    must(await seeMedia(arjun, added.id))
  })
})
