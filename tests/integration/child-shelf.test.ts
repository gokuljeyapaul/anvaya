import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TOOTH_SHOW } from '../../api/src/integrations/fake'
import {
  approves,
  createChild,
  handedOver,
  leaveView,
  NOT_FOUND,
  openView,
  previewFor,
  putOnShelf,
} from '../support/children'
import {
  seeShelf,
  seeStory,
  seeStories,
  shelves,
  takeOffShelf,
  tellsAStory,
  TITLE,
  withAChild,
} from '../support/children'
import { seeCircles } from '../support/home'
import type { Household } from '../support/children'
import { PASSWORD, startAlone } from '../support/circles'
import { appaJoins, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
const LOOK_AGAIN = { ok: false, error: 'look_again' }
const NOT_FOR_CHILDREN = { ok: false, error: 'not_for_children' }

let world: World
beforeEach(async () => {
  world = await createWorld()
})
const shelfOf = async ({ meera, child }: Household) => must(await seeShelf(meera.call, child.id)).items

describe('putting a story on the shelf', () => {
  let family: Household
  beforeEach(async () => {
    family = await withAChild(world)
  })

  it('nothing is there by itself, however gentle', async () => {
    await tellsAStory(world, family)
    await world.tick()
    expect(await shelfOf(family)).toEqual([])
  })

  it('takes the mark of having looked, for this story, title and child', async () => {
    const { meera, child, circle, storyId } = family
    const { mark } = must(await previewFor(meera.call, child.id, storyId))
    const another = must(
      await createChild(meera.call, circle, { name: 'Chinnu', ageBand: '0-3', iAmTheirGuardian: true }),
    )
    const { storyId: second } = await tellsAStory(world, family)
    expect(await putOnShelf(meera.call, child.id, storyId, 'x'.repeat(mark.length))).toEqual(LOOK_AGAIN)
    expect(await putOnShelf(meera.call, child.id, storyId, mark, 'Another title')).toEqual(LOOK_AGAIN)
    expect(await putOnShelf(meera.call, child.id, second, mark)).toEqual(LOOK_AGAIN)
    expect(await putOnShelf(meera.call, another.id, storyId, mark)).toEqual(LOOK_AGAIN)
    expect(await shelfOf(family)).toEqual([])
    must(await putOnShelf(meera.call, child.id, storyId, mark))
    // Pressed twice, it is there once.
    must(await putOnShelf(meera.call, child.id, storyId, mark))
    expect(await shelfOf(family)).toEqual([{ turnId: storyId, title: TITLE, isOpen: true }])
  })

  it.each([
    ['sad', { kind: 'memory', mood: 'sad' }],
    ['unsure', { kind: 'tale', mood: 'unsure' }],
    ['of another kind', { kind: 'other', mood: 'gentle' }],
    ['judged in words we do not know', { kind: 'memory', mood: 'quite gentle' }],
  ])('refuses one that is %s, and says so', async (_how, judged) => {
    world.judge.says = judged
    const { storyId } = await tellsAStory(world, family)
    expect(await previewFor(family.meera.call, family.child.id, storyId)).toEqual(NOT_FOR_CHILDREN)
    expect(await putOnShelf(family.meera.call, family.child.id, storyId, 'x'.repeat(64))).toEqual(NOT_FOR_CHILDREN)
  })

  it('refuses one that nobody has judged', async () => {
    const { storyId } = await tellsAStory(world, family, { aiAllowed: false })
    expect(await previewFor(family.meera.call, family.child.id, storyId)).toEqual(NOT_FOR_CHILDREN)
  })

  it('takes one without a show when the theatre failed', async () => {
    world.ai.broken.add('direct')
    const { storyId } = await tellsAStory(world, family)
    expect(must(await previewFor(family.meera.call, family.child.id, storyId)).story.scenes).toEqual([])
  })

  it('takes only stories the adult can hear, from this circle', async () => {
    const { arjun, meera, circle, child } = family
    const unconfirmed = await tellsAStory(world, family, { confirmed: false })
    expect(await previewFor(meera.call, child.id, unconfirmed.storyId)).toEqual(NOT_FOUND)
    const cousins = must(await startAlone(meera.call, 'Cousins'))
    const other = must(await createChild(meera.call, cousins))
    expect(await previewFor(meera.call, other.id, family.storyId)).toEqual(NOT_FOUND)
    // Whoever asked hears it before it is confirmed, but a child waits for that.
    const his = must(await createChild(arjun.call, circle))
    expect((await previewFor(arjun.call, his.id, unconfirmed.storyId)).ok).toBe(false)
  })

  it('takes neither a question nor a reply', async () => {
    const { arjun, circle } = family
    const { thread, linkUrl } = await tellsAStory(world, family)
    await appaJoins(world, { arjun: arjun.call, circle, thread, linkUrl, expiresAt: null })
    must(await arjun.call('reply', { threadId: thread.id, said: { kind: 'text', text: 'And then?' } }))
    const { turns } = must(await arjun.call('seeThread', { threadId: thread.id }))
    const his = must(await createChild(arjun.call, circle))
    for (const { id } of turns.filter(({ kind }) => kind !== 'story')) {
      expect((await previewFor(arjun.call, his.id, id)).ok).toBe(false)
    }
    expect(turns).toHaveLength(3)
  })
})

describe('what the child gets', () => {
  it('is exactly what the adult saw', async () => {
    const family = await withAChild(world)
    await approves(family, [1])
    const { meera, child, storyId } = family
    const { story, mark } = must(await previewFor(meera.call, child.id, storyId))
    expect(story).toMatchObject({ turnId: storyId, title: TITLE, scenes: [TOOTH_SHOW.scenes[1]] })
    must(await putOnShelf(meera.call, child.id, storyId, mark))
    must(await seeCircles(meera.call))
    const { phone } = await opened(family)
    const got = must(await seeStory(phone, storyId))
    const same = ({ turnId, title, from, scenes }: typeof story) => ({ turnId, title, from, scenes })
    expect(same(got)).toEqual(same(story))
    expect(await world.files.open(got.url)).not.toBeNull()
  })

  it('leaves out a show that nobody approved, even for the one who may preview it', async () => {
    const { arjun, circle, phone, storyId } = await handedOver(world)
    expect(must(await seeStory(phone, storyId)).scenes).toEqual([])
    expect(must(await arjun.call('seeShow', { turnId: storyId })).scenes).not.toEqual([])
    const his = must(await createChild(arjun.call, circle))
    expect(must(await previewFor(arjun.call, his.id, storyId)).story.scenes).toEqual([])
  })

  it('is only what is on this shelf', async () => {
    const family = await handedOver(world)
    const { storyId } = await tellsAStory(world, family)
    expect(await seeStory(family.phone, storyId)).toEqual(NOT_FOUND)
    expect(must(await seeStories(family.phone)).items.map(({ turnId }) => turnId)).toEqual([family.storyId])
  })
})

describe('something changes later', () => {
  let family: Awaited<ReturnType<typeof handedOver>>
  beforeEach(async () => {
    family = await handedOver(world)
  })
  const isGone = async () => {
    expect(must(await seeStories(family.phone)).items).toEqual([])
    expect(await seeStory(family.phone, family.storyId)).toEqual(NOT_FOUND)
  }

  it('other scenes stay closed until the adult has looked again', async () => {
    await approves(family, [0, 1])
    await isGone()
    must(await leaveView(family.phone, { password: PASSWORD }))
    expect(await shelfOf(family)).toEqual([{ turnId: family.storyId, title: TITLE, isOpen: false }])
    await shelves(family.meera.call, family.child.id, family.storyId)
    expect(await shelfOf(family)).toMatchObject([{ isOpen: true }])
  })

  it('a story that is no longer judged gentle closes', async () => {
    const sad = JSON.stringify({ kind: 'memory', mood: 'sad' })
    await world.db.query(`update derived set content = $1::jsonb where kind = 'judgement'`, [sad])
    await isGone()
  })

  it('a story the adult can no longer hear closes', async () => {
    await world.db.query('update turn set speaker_confirmed_by = null, speaker_confirmed_at = null')
    await isGone()
  })

  it('whoever told it takes it back from every shelf', async () => {
    const { storyId, thread, linkUrl } = await tellsAStory(world, family)
    must(await leaveView(family.phone, { password: PASSWORD }))
    await shelves(family.meera.call, family.child.id, storyId)
    const asked = { arjun: family.arjun.call, circle: family.circle, thread, linkUrl, expiresAt: null }
    const appa = await appaJoins(world, asked)
    must(await appa('deleteTurn', { turnId: storyId }))
    await world.settle()
    expect((await shelfOf(family)).map(({ turnId }) => turnId)).not.toContain(storyId)
  })

  it('the adult takes it off, and nothing else happens to it', async () => {
    must(await leaveView(family.phone, { password: PASSWORD }))
    must(await takeOffShelf(family.meera.call, family.child.id, family.storyId))
    expect(await shelfOf(family)).toEqual([])
    must(await family.arjun.call('play', { turnId: family.storyId }))
  })
})

async function opened(family: Household) {
  must(await openView(family.meera.call, family.child.id))
  return { phone: family.meera.call }
}
