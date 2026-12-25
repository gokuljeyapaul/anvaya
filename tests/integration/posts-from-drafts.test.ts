import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChild } from '../support/children'
import { everything } from '../support/housekeeping'
import {
  allowAi,
  catchUp,
  draftWorld,
  failure,
  seeDraft,
  showsPage,
  speaks,
  SPOKEN,
  startDraft,
  WRITTEN,
} from '../support/letter-drafts'
import type { DraftWorld } from '../support/letter-drafts'
import { sendLetter, twoWriters } from '../support/letters'
import type { Writers } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { opens, seeMedia, sends } from '../support/media'
import { must } from '../support/people'
import { changePost, createPost, seePost, sees, seeTimeline } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000 })
const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

describe('a post that was spoken or handwritten', () => {
  let world: DraftWorld
  let family: Writers

  beforeEach(async () => {
    world = await draftWorld()
    family = await twoWriters(world)
    await allowAi(family.arjun.call)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  async function drafted(mediaIds: string[]): Promise<string> {
    const { id } = must(await startDraft(family.arjun.call, mediaIds))
    await catchUp(world, 5)
    return id
  }
  const posts = (post: object) => createPost(family.arjun.call, { circleIds: [family.circle.id], ...post })

  it('says what its writer made of it and where the words came from, and the draft is gone', async () => {
    const { arjun, meera } = family
    const recording = await speaks(world, arjun.call)
    const draftId = await drafted([recording])
    const text = 'Dear all, the MANGOES came!'
    const own = must(await posts({ text, draftId }))
    expect(own).toMatchObject({ text, textFrom: 'speech', media: [], changed: false })
    expect(must(await seePost(meera.call, own.id))).toMatchObject({ text, textFrom: 'speech' })
    expect(must(await seeTimeline(meera.call)).items[0]?.post?.textFrom).toBe('speech')
    await world.settle()
    expect(await seeDraft(arjun.call, draftId)).toEqual(HIDDEN)
    // It didn't go along, so nobody needs it any more.
    expect(await seeMedia(arjun.call, recording)).toEqual(HIDDEN)
    expect(world.files.stored.size).toBe(0)
    expect(await posts({ text, draftId })).toEqual(INVALID)
  })

  it('takes the recording along only when its writer says so', async () => {
    const recording = await speaks(world, family.arjun.call)
    const draftId = await drafted([recording])
    const { id } = must(await posts({ text: SPOKEN, mediaIds: [recording], draftId }))
    await world.settle()
    expect(must(await seePost(family.meera.call, id)).media.map((one) => one.id)).toEqual([recording])
    expect(await opens(world, family.meera.call, recording)).not.toBeNull()
  })

  it('always takes every page along, once and in order, with whatever else was chosen', async () => {
    const { arjun, meera } = family
    const pages = [await showsPage(world, arjun.call, 2), await showsPage(world, arjun.call, 1)]
    const picture = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
    const draftId = await drafted(pages)
    const { id } = must(await posts({ text: WRITTEN, mediaIds: [...pages.slice(1), picture], draftId }))
    const seen = must(await seePost(meera.call, id))
    expect(seen.textFrom).toBe('pages')
    expect(seen.media.map((one) => one.id)).toEqual([...pages, picture])
  })

  it('needs no words when the pages can’t be typed out, and keeps private what is private', async () => {
    const { arjun, meera } = family
    world.helpers.before.look_pages = () => {
      throw failure('NothingWritten', true, 'give_up')
    }
    const page = await showsPage(world, arjun.call)
    const own = must(await posts({ draftId: await drafted([page]), circleIds: [] }))
    expect(own).toMatchObject({ text: null, media: [{ id: page }], circles: [] })
    expect(own).not.toHaveProperty('textFrom')
    expect(await seePost(meera.call, own.id)).toEqual(HIDDEN)
    expect(await seeMedia(meera.call, page)).toEqual(HIDDEN)
    expect(await opens(world, arjun.call, page)).not.toBeNull()
    expect(world.problems.splice(0).map(String).join()).toContain('NothingWritten')
  })

  it('stays as it was posted when the words come later', async () => {
    world.helpers.working = true
    const page = await showsPage(world, family.arjun.call)
    const draftId = await drafted([page])
    const { id } = must(await posts({ text: 'See the card', draftId }))
    world.helpers.working = false
    await catchUp(world)
    const seen = must(await seePost(family.meera.call, id))
    expect(seen).toMatchObject({ text: 'See the card', media: [{ id: page }], changed: false })
    expect(seen).not.toHaveProperty('textFrom')
  })

  it('needs something in it: a recording that stays behind and no words are nothing', async () => {
    const recording = await speaks(world, family.arjun.call)
    const draftId = await drafted([recording])
    expect(await posts({ draftId })).toEqual(INVALID)
    expect(must(await seeDraft(family.arjun.call, draftId)).status).toBe('ready')
    expect(await opens(world, family.arjun.call, recording)).not.toBeNull()
  })

  it('is made from its writer’s own draft only, and any other sounds like one that never was', async () => {
    const { arjun, meera, circle } = family
    const page = await showsPage(world, arjun.call)
    const draftId = await drafted([page])
    const before = await everything(world)
    for (const id of [draftId, crypto.randomUUID()]) {
      const post = { text: 'Mine now', circleIds: [circle.id], draftId: id }
      expect(await createPost(meera.call, post)).toEqual(INVALID)
    }
    expect(await everything(world)).toEqual(before)
    expect(await sees(arjun.call)).toEqual([])
  })

  it('is left alone, pages and all, when the post is refused for anything else', async () => {
    const { arjun, meera, circle } = family
    const draftId = await drafted([await showsPage(world, arjun.call)])
    const theirs = await sends(world, meera.call, jpeg(), { contentType: 'image/jpeg' })
    const before = await everything(world)
    for (const [wrong, refusal] of [
      [{ mediaIds: [theirs] }, INVALID],
      [{ circleIds: [circle.id, crypto.randomUUID()] }, INVALID],
      [{ forChildId: crypto.randomUUID() }, HIDDEN],
    ] as const) {
      expect(await posts({ text: WRITTEN, draftId, ...wrong })).toEqual(refusal)
      expect(await everything(world)).toEqual(before)
    }
    must(await posts({ text: WRITTEN, draftId }))
  })

  it('becomes one thing: a post or a letter, and never both', async () => {
    const { arjun, circle } = family
    const letter = { to: 'everyone', text: WRITTEN } as const
    const first = await drafted([await showsPage(world, arjun.call, 1)])
    must(await posts({ text: WRITTEN, draftId: first }))
    expect(await sendLetter(arjun.call, circle, { ...letter, draftId: first })).toEqual(INVALID)
    const second = await drafted([await showsPage(world, arjun.call, 2)])
    must(await sendLetter(arjun.call, circle, { ...letter, draftId: second }))
    expect(await posts({ text: WRITTEN, draftId: second })).toEqual(INVALID)
  })

  it('can be for a child, and corrected like any other', async () => {
    const { arjun, meera, circle } = family
    const child = must(await createChild(arjun.call, circle))
    const draftId = await drafted([await speaks(world, arjun.call)])
    const { id } = must(await posts({ text: SPOKEN, draftId, forChildId: child.id }))
    expect(must(await seePost(meera.call, id))).toMatchObject({ textFrom: 'speech', forChild: { name: child.name } })
    must(await changePost(arjun.call, id, { text: 'The mangoes came.' }))
    const corrected = { text: 'The mangoes came.', textFrom: 'speech', changed: true }
    expect(must(await seePost(meera.call, id))).toMatchObject(corrected)
  })

  it('says nothing about words that were taken out again', async () => {
    const { arjun, meera } = family
    const draftId = await drafted([await showsPage(world, arjun.call)])
    const { id } = must(await posts({ text: WRITTEN, draftId }))
    must(await changePost(arjun.call, id, { text: null }))
    expect(must(await seePost(meera.call, id))).not.toHaveProperty('textFrom')
  })
})
