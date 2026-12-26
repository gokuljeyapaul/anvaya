import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { leaveCircle, relativeIn, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { everything } from '../support/housekeeping'
import { minutesPass } from '../support/letter-drafts'
import { letterWorld, removeLetter, seeLetter, twoWriters, writeTo } from '../support/letters'
import type { LetterWorld, Writers } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { opens, seeMedia, sends } from '../support/media'
import { createMemory, put, putsIn, seeMemory, shareMemory, unshareMemory } from '../support/memories'
import type { Put } from '../support/memories'
import { must } from '../support/people'
import { deletePost, joins, seePost, sharePost, unsharePost, writes } from '../support/timelines'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

/** Arjun and Meera are in one circle. Kavya is only in the other, with Arjun. */
describe('what somebody sees in a shared memory', () => {
  let world: LetterWorld
  let family: Writers
  let kavya: Someone
  let cousins: Writers['circle']

  beforeEach(async () => {
    world = await letterWorld()
    family = await twoWriters(world)
    cousins = must(await startAlone(family.arjun.call, 'Cousins'))
    kavya = await relativeIn(world, cousins, 'Kavya')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const make = async (things: Put[], ...circles: Writers['circle'][]) =>
    must(await createMemory(family.arjun.call, { title: 'Summer', things, circleIds: circles.map(({ id }) => id) })).id
  const look = async ({ call }: Someone, id: string) => {
    const memory = must(await seeMemory(call, id))
    return { puts: putsIn(memory), someForOthers: memory.someForOthers }
  }
  const withPicture = async ({ call }: Someone, circles: Writers['circle'][]) => {
    const mediaId = await sends(world, call, jpeg(), { contentType: 'image/jpeg' })
    return { mediaId, post: put('post', await writes(call, 'A secret beach', circles, { mediaIds: [mediaId] })) }
  }

  it('is only what they could open by itself, and it gives nobody new access', async () => {
    const { arjun, meera, circle } = family
    const hers = await withPicture(meera, [circle])
    const own = await withPicture(arjun, [])
    const letter = put('letter', must(await writeTo(arjun.call, circle, meera, 'A secret letter')).id)
    const things = [hers.post, own.post, letter]
    const id = await make(things, circle, cousins)

    expect(await look(arjun, id)).toEqual({ puts: things, someForOthers: false })
    expect(await look(meera, id)).toEqual({ puts: [hers.post, letter], someForOthers: true })
    expect(await look(kavya, id)).toEqual({ puts: [], someForOthers: true })
    expect(await seePost(kavya.call, hers.post.id)).toEqual(HIDDEN)
    expect(await seePost(meera.call, own.post.id)).toEqual(HIDDEN)
    expect(await seeLetter(kavya.call, letter.id)).toEqual(HIDDEN)
    for (const mediaId of [hers.mediaId, own.mediaId]) expect(await seeMedia(kavya.call, mediaId)).toEqual(HIDDEN)
    const shown = JSON.stringify(must(await seeMemory(kavya.call, id)))
    for (const secret of ['secret', 'post"', 'letter"', hers.post.id, own.post.id, letter.id]) {
      expect(shown).not.toContain(secret)
    }
  })

  it('looks the same however much is hidden', async () => {
    const posts = [await writes(family.arjun.call, 'One'), await writes(family.arjun.call, 'Two')]
    const seen: object[] = []
    for (const things of [posts.slice(1), posts]) {
      const id = await make(
        things.map((post) => put('post', post)),
        cousins,
      )
      seen.push({ ...must(await seeMemory(kavya.call, id)), id: null })
    }
    expect(seen[0]).toEqual(seen[1])
  })

  it('grows when something is shared with them too', async () => {
    const post = put('post', await writes(family.arjun.call, 'The beach'))
    const id = await make([post], cousins)
    must(await sharePost(family.arjun.call, post.id, cousins))
    expect(await look(kavya, id)).toEqual({ puts: [post], someForOthers: false })
  })

  it('includes files put straight into it, for as long as it is shared with them', async () => {
    const { arjun, meera, circle } = family
    const mediaId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
    const id = await make([put('media', mediaId)])
    for (const { call } of [meera, kavya]) {
      expect(await seeMemory(call, id)).toEqual(HIDDEN)
      expect(await seeMedia(call, mediaId)).toEqual(HIDDEN)
    }
    for (let time = 0; time < 2; time += 1) must(await shareMemory(arjun.call, id, circle))
    expect(await opens(world, meera.call, mediaId)).not.toBeNull()
    expect(await seeMedia(kavya.call, mediaId)).toEqual(HIDDEN)
    for (let time = 0; time < 2; time += 1) must(await unshareMemory(arjun.call, id, circle))
    expect(await seeMemory(meera.call, id)).toEqual(HIDDEN)
    expect(await seeMedia(meera.call, mediaId)).toEqual(HIDDEN)
    must(await shareMemory(arjun.call, id, circle))
    must(await leaveCircle(meera.call, circle))
    expect(await seeMemory(meera.call, id)).toEqual(HIDDEN)
    expect(await seeMedia(meera.call, mediaId)).toEqual(HIDDEN)
  })

  it.each([
    ['deleted', deletePost],
    ['no longer shared', (call: Someone['call'], id: string) => unsharePost(call, id, family.circle)],
  ])('loses what was %s, and nothing says that it was there', async (_what, act) => {
    const { arjun, meera, circle } = family
    await joins(world, circle, kavya)
    const hers = await withPicture(meera, [circle])
    const stays = put('post', await writes(arjun.call, 'It stays', [circle]))
    const id = await make([hers.post, stays], circle)
    must(await act(meera.call, hers.post.id))
    for (const one of [arjun, kavya]) expect(await look(one, id)).toEqual({ puts: [stays], someForOthers: false })
    expect(await seeMedia(arjun.call, hers.mediaId)).toEqual(HIDDEN)
  })

  it('has only letters that have landed, and loses one its owner removed', async () => {
    const { arjun, meera, circle } = family
    const tomorrow = { at: world.clock.in({ days: 1 }) }
    const { id: letterId } = must(await writeTo(arjun.call, circle, meera, 'A secret letter', tomorrow))
    const letter = put('letter', letterId)
    // Not even its sender may use it yet, because they can still take it back.
    for (const { call } of [arjun, meera]) {
      expect(await createMemory(call, { title: 'Letters', things: [letter] })).toEqual(INVALID)
    }
    world.clock.pass({ days: 2 })
    const id = await make([letter], circle, cousins)
    const seen = must(await seeMemory(meera.call, id))
    expect(seen.things[0]?.letter).toEqual(must(await seeLetter(meera.call, letterId)))
    expect(await look(kavya, id)).toEqual({ puts: [], someForOthers: true })

    must(await removeLetter(arjun.call, letterId))
    expect(await look(arjun, id)).toEqual({ puts: [], someForOthers: false })
    expect(await look(kavya, id)).toEqual({ puts: [], someForOthers: false })
    must(await removeLetter(meera.call, letterId))
    await world.settle()
    // Open screens hear for a day which letter went, and that says nothing else.
    await minutesPass(world, 24 * 60 + 1)
    await world.tick()
    expect(JSON.stringify(await everything(world))).not.toContain(letterId)
  })
})
