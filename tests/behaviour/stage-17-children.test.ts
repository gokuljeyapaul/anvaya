import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TOOTH_SHOW } from '../../api/src/integrations/fake'
import {
  approves,
  CHILDREN_MAX,
  createChild,
  handedOver,
  KAVYA,
  leaveView,
  NOT_FOUND,
  previewFor,
  removeChild,
} from '../support/children'
import { asks, seeThread, tells } from '../support/conversations'
import { seeCircles, seeNews } from '../support/home'
import { seeChildren, seeStories, seeStory, seeView, shelves, TITLE, VIEW_OPEN, withAChild } from '../support/children'
import { endViews, openView, seePhones, tellsAStory } from '../support/children'
import { membersOf, PASSWORD, relativeIn, send } from '../support/circles'
import { everything } from '../support/housekeeping'
import { seeLetter, sendLetter } from '../support/letters'
import { wav } from '../support/made/wav'
import { minutesPass } from '../support/letter-drafts'
import { sends } from '../support/media'
import { ask, must, QUESTION } from '../support/people'
import { lendVoice } from '../support/readings'
import { changePost, createPost, seeChildPosts, seePost, seeTimeline, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { WEBM } from '../support/made/voices'

vi.setConfig({ testTimeout: 30_000 })

describe('17. Children', () => {
  let world: World
  beforeEach(async () => {
    world = await createWorld()
  })

  it("17.1 A child's profile always belongs to one or two people who each say they are the parent or guardian. A core member makes it. It is a nickname and an age group. It has no email, password, passkey, sign-in or private link.", async () => {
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

  it("17.3 A child's voice is never copied. What an adult records for a child is never used as anybody's voice.", async () => {
    const { phone, meera, circle, child } = await handedOver(world)
    expect(await phone('startUpload', WEBM)).toEqual(VIEW_OPEN)
    expect(await phone('startMedia', { kind: 'voice', contentType: 'audio/wav', bytes: 1000 })).toEqual(VIEW_OPEN)
    expect(await send(phone, 'setConsent', { kind: 'voice_cloning', granted: true })).toEqual(VIEW_OPEN)
    const { rows } = await world.db.query('select 1 from person where id = $1', [child.id])
    expect(rows).toEqual([])

    must(await leaveView(phone, { password: PASSWORD }))
    // As long and as clear as a sample has to be.
    const singing = await sends(world, meera.call, wav(5), { kind: 'voice', contentType: 'audio/wav' })
    const post = { mediaIds: [singing], circleIds: [circle.id], forChildId: child.id }
    must(await createPost(meera.call, post))
    const lends = async () => (await lendVoice(meera.call, singing, [circle])).ok
    expect(await lends()).toBe(false)
    must(await removeChild(meera.call, child.id))
    expect(await lends()).toBe(false)
  })

  it("17.4 A story in the child's view comes with its puppet show, if one was approved. This is an alpha feature.", async () => {
    const family = await withAChild(world)
    const { meera, child, storyId } = family
    expect(must(await previewFor(meera.call, child.id, storyId)).story.scenes).toEqual([])
    await approves(family, [0])
    await shelves(meera.call, child.id, storyId)
    must(await openView(meera.call, child.id))
    expect(must(await seeStory(meera.call, storyId)).scenes).toEqual([
      { ...(TOOTH_SHOW.scenes[0] as object), startMs: 0 },
    ])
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

  it("17.8 An adult can post or send something for their own child. It stays the adult's own, and whoever sees it sees the child's nickname, and never their age group.", async () => {
    const { arjun, meera, circle, child } = await withAChild(world)
    const forHer = { text: 'I drew a mango', forChildId: child.id }
    const { id } = must(await createPost(meera.call, { ...forHer, circleIds: [circle.id] }))
    const letter = must(await sendLetter(meera.call, circle, { ...forHer, to: { personId: arjun.id } }))
    const seen = [must(await seePost(arjun.call, id)), must(await seeLetter(arjun.call, letter.id))]
    expect(seen).toMatchObject([{ author: { name: 'Meera' } }, { from: { name: 'Meera' } }])
    for (const one of seen) expect(one.forChild).toEqual({ name: 'Kuttima' })
    for (const one of seen) expect(JSON.stringify(one.forChild)).not.toContain(child.ageBand)
    expect(await createPost(arjun.call, forHer)).toEqual(NOT_FOUND)
  })

  it('17.9 That adult finds everything they posted for a child in one place, and can put the child on a post or take them off later.', async () => {
    const { arjun, meera, circle, child } = await withAChild(world)
    const first = await writes(meera.call, 'Her first tooth', [circle], { forChildId: child.id })
    const second = await writes(meera.call, 'Her second tooth')
    must(await changePost(meera.call, second, { forChildId: child.id }))
    const found = async () => must(await seeChildPosts(meera.call, child.id)).items.map(({ id }) => id)
    expect(await found()).toEqual([second, first])
    must(await changePost(meera.call, first, { forChildId: null }))
    expect(await found()).toEqual([second])
    expect(await seeChildPosts(arjun.call, child.id)).toEqual(NOT_FOUND)
  })

  it("17.10 When the child's profile goes, what was posted for them stays the adult's, without the nickname.", async () => {
    const { arjun, meera, circle, child } = await withAChild(world)
    const id = await writes(meera.call, 'Her first tooth', [circle], { forChildId: child.id })
    expect(must(await seePost(arjun.call, id)).forChild).toEqual({ name: 'Kuttima' })
    must(await removeChild(meera.call, child.id))
    expect(must(await seePost(arjun.call, id))).toMatchObject({ text: 'Her first tooth', author: { name: 'Meera' } })
    expect(JSON.stringify(await everything(world))).not.toContain('Kuttima')
  })

  it('17.11 An adult can ask something for their own child. Whoever is asked, and the circle, see that it is for that child, with the adult named as the one who asks.', async () => {
    const { arjun, meera, circle, child } = await withAChild(world)
    const kavya = await relativeIn(world, circle, 'Kavya')
    const { id } = await asks(meera, circle, arjun, 'Why is the sea salty?', child.id)
    await world.settle()
    const askedBy = async ({ call }: typeof meera) => {
      const [question] = must(await seeThread(call, { id })).turns
      const { items: cards } = must(await call('seeThreads', { circleId: circle.id }))
      const { items: entries } = must(await seeTimeline(call))
      const entry = entries.find(({ kind, turn }) => kind === 'question' && turn?.threadId === id)
      const card = cards.find((one) => one.id === id)
      expect([question?.author, card?.askedBy, entry?.from]).toEqual(
        Array(3).fill({ personId: meera.id, name: 'Meera' }),
      )
      return [question?.forChild, card?.forChild, entry?.turn?.forChild]
    }
    const named = { name: 'Kuttima' }
    expect(await askedBy(arjun)).toEqual([named, named, named])
    expect(must(await seeNews(arjun.call)).items).toContainEqual(
      expect.objectContaining({ threadId: id, forChild: named }),
    )
    await tells(arjun, meera, { id })
    await world.settle()
    expect(await askedBy(kavya)).toEqual([named, named, named])
    // Only her own adult gets the id.
    expect(await askedBy(meera)).toEqual(Array(3).fill({ ...named, childId: child.id }))
    const input = { circleId: circle.id, tellerId: meera.id, question: QUESTION, withoutJoining: false }
    expect(await ask(arjun.call, { ...input, forChildId: child.id })).toEqual(NOT_FOUND)
  })

  it("17.12 When that adult hands the phone over, they choose 10, 20 or 30 minutes, or no limit, and their last choice for that child is remembered. Once the time is over, the child's view opens nothing more, whatever the phone's clock or the page says. A story that is playing may come to its end. More time takes the adult's own password or passkey.", async () => {
    const { phone, child, storyId } = await handedOver(world, '10_minutes')
    await minutesPass(world, 9)
    must(await seeStory(phone, storyId))
    await minutesPass(world, 1)
    expect(must(await seeView(phone))).toEqual({ name: 'Kuttima', secondsLeft: 0 })
    expect(must(await seeStories(phone))).toEqual({ items: [], next: null })
    expect(await seeStory(phone, storyId)).toEqual(NOT_FOUND)
    expect(await openView(phone, child.id, '30_minutes')).toEqual(VIEW_OPEN)
    must(await leaveView(phone, { password: PASSWORD }))
    expect(must(await seePhones(phone, child.id)).lastTimeLimit).toBe('10_minutes')
    must(await openView(phone, child.id, '30_minutes'))
    must(await seeStory(phone, storyId))
  })

  it("17.13 From another phone, that adult sees which of their own phones are in the child's view, and can end it there. Such a phone opens nothing more, and stays locked. The other parent's phones are never shown.", async () => {
    const { arjun, phone, child, storyId } = await handedOver(world)
    const herOther = world.browser()
    must(await herOther('signIn', { email: 'meera@example.com', password: PASSWORD }))
    expect(await seePhones(arjun.call, child.id)).toEqual(NOT_FOUND)
    expect(must(await seePhones(herOther, child.id)).openOn).toEqual([{ until: null }])
    must(await endViews(herOther, child.id))
    expect(must(await seePhones(herOther, child.id)).openOn).toEqual([])
    expect(await seeStory(phone, storyId)).toEqual(NOT_FOUND)
    expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
  })
})
