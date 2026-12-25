import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TOOTH_SHOW } from '../../api/src/integrations/fake'
import {
  approves,
  CHILDREN_MAX,
  createChild,
  handedOver,
  KAVYA,
  leaveView,
  previewFor,
  removeChild,
} from '../support/children'
import { seeCircles } from '../support/home'
import { seeChildren, seeStories, seeStory, seeView, shelves, TITLE, VIEW_OPEN, withAChild } from '../support/children'
import { openView, tellsAStory } from '../support/children'
import { membersOf, PASSWORD, relativeIn, send } from '../support/circles'
import { everything } from '../support/housekeeping'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { WEBM } from '../support/made/voices'

vi.setConfig({ testTimeout: 30_000 })

describe('17. Children', () => {
  let world: World
  beforeEach(async () => {
    world = await createWorld()
  })

  it("17.1 A child's profile always belongs to one core member who says they are the parent or guardian. It is a nickname and an age group. It has no email, password, passkey, sign-in or private link.", async () => {
    const { meera, arjun, circle, child } = await withAChild(world)
    expect(child).toEqual({ id: child.id, circleId: circle.id, name: KAVYA.name, ageBand: KAVYA.ageBand })
    expect(must(await seeChildren(arjun.call)).items).toEqual([])
    const kavya = await relativeIn(world, circle, 'Kavya')
    expect((await createChild(kavya.call, circle)).ok).toBe(false)
    expect((await createChild(meera.call, circle, { ...KAVYA, iAmTheirGuardian: false })).ok).toBe(false)
    expect((await membersOf(meera.call, circle)).map(({ id }) => id)).not.toContain(child.id)
  })

  it("17.2 That adult opens the child's view, which shows only what they put there, one thing at a time, after seeing it as the child will. Only stories judged gentle can be put there.", async () => {
    const family = await handedOver(world)
    expect(must(await seeView(family.phone))).toEqual({ name: 'Kuttima' })
    const onlyOne = { turnId: family.storyId, title: TITLE, from: expect.any(String) as unknown }
    expect(must(await seeStories(family.phone))).toEqual({ items: [onlyOne], next: null })
    must(await seeStory(family.phone, family.storyId))
    must(await leaveView(family.phone, { password: PASSWORD }))
    world.judge.says = { kind: 'memory', mood: 'sad' }
    const { storyId } = await tellsAStory(world, family)
    const refused = await previewFor(family.meera.call, family.child.id, storyId)
    expect(refused).toEqual({ ok: false, error: 'not_for_children' })
  })

  it("17.3 A child's voice is never copied, because Anvaya never records a child.", async () => {
    const { phone, child } = await handedOver(world)
    expect(await phone('startUpload', WEBM)).toEqual(VIEW_OPEN)
    expect(await phone('startMedia', { kind: 'voice', contentType: 'audio/wav', bytes: 1000 })).toEqual(VIEW_OPEN)
    expect(await send(phone, 'setConsent', { kind: 'voice_cloning', granted: true })).toEqual(VIEW_OPEN)
    const { rows } = await world.db.query('select 1 from person where id = $1', [child.id])
    expect(rows).toEqual([])
  })

  it("17.4 A story in the child's view comes with its puppet show, if one was approved. This is an alpha feature.", async () => {
    const family = await withAChild(world)
    const { meera, child, storyId } = family
    expect(must(await previewFor(meera.call, child.id, storyId)).story.scenes).toEqual([])
    await approves(family, [0])
    await shelves(meera.call, child.id, storyId)
    must(await openView(meera.call, child.id))
    expect(must(await seeStory(meera.call, storyId)).scenes).toEqual([TOOTH_SHOW.scenes[0]])
  })

  it("17.5 Removing the child's profile removes everything kept for them.", async () => {
    const { meera, child, storyId } = await withAChild(world)
    await shelves(meera.call, child.id, storyId)
    must(await removeChild(meera.call, child.id))
    const left = JSON.stringify(await everything(world))
    for (const theirs of [child.id, KAVYA.name, TITLE]) expect(left).not.toContain(theirs)
    must(await meera.call('play', { turnId: storyId }))
  })

  it("17.6 Leaving the child's view takes the adult's own password or passkey. Until then, that phone can do nothing else.", async () => {
    const { phone } = await handedOver(world)
    expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
    expect(await phone('signOut', {})).toEqual(VIEW_OPEN)
    expect((await leaveView(phone, { password: 'a-guess-by-a-child' })).ok).toBe(false)
    must(await leaveView(phone, { password: PASSWORD }))
    must(await seeCircles(phone))
  })

  it("17.7 One adult can keep up to 12 children's profiles.", async () => {
    const { meera, circle } = await withAChild(world)
    for (let n = 1; n < CHILDREN_MAX; n += 1) must(await createChild(meera.call, circle))
    expect(await createChild(meera.call, circle)).toEqual({ ok: false, error: 'children_full' })
    expect(must(await seeChildren(meera.call)).items).toHaveLength(CHILDREN_MAX)
  })
})
