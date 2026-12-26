import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invitationFor, invite, newPerson, PASSWORD, relativeIn } from '../support/circles'
import {
  allThatIsShownTo,
  beforeAppaJoins,
  joinsAsAppa,
  memberSeenBy,
  saysIsThem,
  SECRETS,
  WAYS,
} from '../support/confirming'
import type { Before, Joined } from '../support/confirming'
import { goingTo, has, letterWorld, removeLetter, seeLetter, timelineOf, writeTo } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { seeMedia } from '../support/media'
import { ask, must } from '../support/people'
import { atHome } from '../support/home'
import { accepts, joins } from '../support/invitations'

vi.setConfig({ testTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }
const REALLY = { kind: 'text', text: 'Really?' } as const

describe.each(Object.entries(WAYS))('Appa takes his place %s', (_, joins) => {
  let world: LetterWorld
  let family: Before
  let appa: Joined

  beforeEach(async () => {
    world = await letterWorld()
    family = await beforeAppaJoins(world)
    appa = await joins(world, family)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('and what is between him and Meera stays closed, whatever he asks for', async () => {
    const { threadId, storyId, letterId, pictureId, circle } = family
    expect(await appa.call('seeThread', { threadId })).toEqual(HIDDEN)
    expect(await appa.call('play', { turnId: storyId })).toEqual(HIDDEN)
    expect(await appa.call('reply', { threadId, said: REALLY })).toEqual(HIDDEN)
    expect(await appa.call('seeShow', { turnId: storyId })).toEqual(HIDDEN)
    // Whoever this is may not destroy it either.
    expect(await appa.call('deleteTurn', { turnId: storyId })).toEqual(HIDDEN)
    expect(await seeLetter(appa.call, letterId)).toEqual(HIDDEN)
    expect(await removeLetter(appa.call, letterId)).toEqual(HIDDEN)
    expect(await seeMedia(appa.call, pictureId)).toEqual(HIDDEN)

    const shown = await allThatIsShownTo(appa.call, circle)
    for (const secret of [...Object.values(SECRETS), threadId, storyId, letterId]) expect(shown).not.toContain(secret)
  })

  it('and what is between him and Arjun, or for everyone, opens at once', async () => {
    const { arjunsThreadId, arjunsLetterId, toAllId } = family
    must(await appa.call('seeThread', { threadId: arjunsThreadId }))
    must(await appa.call('reply', { threadId: arjunsThreadId, said: REALLY }))
    for (const id of [arjunsLetterId, toAllId]) must(await seeLetter(appa.call, id))
    expect((await has(appa.call)).letters.toSorted()).toEqual(['Happy Pongal, all of you!', 'The mangoes came.'])
  })

  it('and it all opens when Meera says yes, once, with the dates it always had', async () => {
    const { threadId, storyId, letterId, pictureId, circle, meera } = family
    const asked = must(await meera.call('seeThread', { threadId })).turns
    const { sentAt } = must(await seeLetter(meera.call, letterId))
    world.clock.pass({ days: 9 })
    must(await saysIsThem(meera.call, circle, appa.id, true))

    const { turns } = must(await appa.call('seeThread', { threadId }))
    expect(turns.map(({ id, createdAt }) => [id, createdAt])).toEqual(asked.map(({ id, createdAt }) => [id, createdAt]))
    must(await appa.call('play', { turnId: storyId }))
    const card = (await timelineOf(appa.call)).items.find(({ turn }) => turn?.threadId === threadId)
    expect(card?.gathering?.latest).toMatchObject({ threadId, turnId: asked.at(-1)?.id })
    must(await appa.call('reply', { threadId, said: REALLY }))
    must(await seeMedia(appa.call, pictureId))
    const { items } = await timelineOf(appa.call)
    expect(items.find(({ id }) => id === letterId)).toMatchObject({ arrivedAt: sentAt, letter: { sentAt } })
    expect(must(await atHome(appa.call)).news.map((one) => one.threadId)).toContain(threadId)
    // The story is his again, and so is the choice to delete it.
    must(await appa.call('deleteTurn', { turnId: storyId }))
  })
})

describe('what everybody is told', () => {
  let world: LetterWorld
  let family: Before

  beforeEach(async () => {
    world = await letterWorld()
    family = await beforeAppaJoins(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('everyone sees that Appa joined and who invited him, and each what they have said themselves', async () => {
    const { arjun, arjunId, meera, circle, appaId } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    expect(await memberSeenBy(meera.call, circle, appaId)).toMatchObject({
      joined: false,
      invitedBy: null,
      confirmed: null,
    })
    await joinsAsAppa(world, family)
    const joined = { joined: true, invitedBy: { personId: arjunId, name: 'Arjun' } }
    expect(await memberSeenBy(arjun, circle, appaId)).toMatchObject({ ...joined, confirmed: 'invited' })
    // Kavya has nothing from before. Saying so to anybody would tell them that Meera has.
    for (const { call } of [meera, kavya]) {
      expect(await memberSeenBy(call, circle, appaId)).toMatchObject({ ...joined, confirmed: 'waiting' })
    }
    must(await saysIsThem(meera.call, circle, appaId, true))
    expect(await memberSeenBy(meera.call, circle, appaId)).toMatchObject({ confirmed: 'yes' })
    expect(await memberSeenBy(kavya.call, circle, appaId)).toMatchObject({ confirmed: 'waiting' })
  })

  it('Appa is told nothing that waits, not even that something does', async () => {
    const { meera, circle, appaId, threadId } = family
    const appa = await joinsAsAppa(world, family)
    const before = await allThatIsShownTo(appa.call, circle)
    const mail = [...world.email.sent]

    must(await writeTo(meera.call, circle, { id: appaId }, SECRETS.later))
    must(await writeTo(meera.call, circle, { id: appaId }, SECRETS.later, { at: world.clock.in({ days: 2 }) }))
    must(await meera.call('reply', { threadId, said: REALLY }))
    const question = { kind: 'text', text: SECRETS.question } as const
    must(await ask(meera.call, { circleId: circle.id, tellerId: appaId, question, withoutJoining: false }))
    await world.tick()
    await world.settle()

    expect(await allThatIsShownTo(appa.call, circle)).toBe(before)
    expect(world.email.sent).toEqual(mail)
  })

  it('Meera is told that her letter waits for her, and then that it has landed', async () => {
    const { meera, circle, appaId, letterId } = family
    expect(await goingTo(meera.call, letterId)).toEqual({ Raman: 'landed' })
    const appa = await joinsAsAppa(world, family)
    expect(await goingTo(meera.call, letterId)).toEqual({ Raman: 'waits_for_you' })
    const { id, sentAt } = must(await writeTo(meera.call, circle, { id: appaId }, SECRETS.later))
    expect(await goingTo(meera.call, id)).toEqual({ Raman: 'waits_for_you' })
    // Not one to everyone, which he can read already.
    expect(Object.values(await goingTo(meera.call, family.toAllId))).toEqual(['landed', 'landed'])

    world.clock.pass({ days: 3 })
    must(await saysIsThem(meera.call, circle, appaId, true))
    expect(await goingTo(meera.call, id)).toEqual({ Raman: 'landed' })
    expect((await timelineOf(appa.call)).items.find((one) => one.id === id)).toMatchObject({ arrivedAt: sentAt })
  })

  it('a letter on its way when she says yes is an envelope from then on, and lands on its day', async () => {
    const { meera, circle, appaId } = family
    const appa = await joinsAsAppa(world, family)
    must(await writeTo(meera.call, circle, { id: appaId }, SECRETS.later, { at: world.clock.in({ days: 2 }) }))
    expect((await has(appa.call)).coming).toBe(0)
    must(await saysIsThem(meera.call, circle, appaId, true))
    expect((await has(appa.call)).coming).toBe(1)
    world.clock.pass({ days: 2 })
    expect((await has(appa.call)).letters).toContain(SECRETS.later)
  })

  it('what Appa writes himself is his to see, but an answer waits for a yes', async () => {
    const { meera, circle, appaId } = family
    const appa = await joinsAsAppa(world, family)
    must(await writeTo(appa.call, circle, meera, 'Is the baby well?'))
    expect((await has(appa.call)).letters).toContain('Is the baby well?')
    expect((await has(meera.call)).letters).toContain('Is the baby well?')

    const question = { kind: 'text', text: 'What do you remember of the old house?' } as const
    const input = { circleId: circle.id, tellerId: meera.id, question, withoutJoining: false }
    const { id: threadId } = must(await ask(appa.call, input)).thread
    const answer = must(await meera.call('reply', { threadId, said: REALLY }))
    const kindsHeard = async () => must(await appa.call('seeThread', { threadId })).turns.map(({ kind }) => kind)
    expect(await kindsHeard()).toEqual(['question'])
    // Confirming its speaker would open her story to the whole circle.
    expect(await appa.call('confirmSpeaker', { turnId: answer.id })).toEqual(HIDDEN)
    must(await saysIsThem(meera.call, circle, appaId, true))
    expect(await kindsHeard()).toEqual(['question', 'story'])
  })

  it('a story the whole circle hears is open to Appa too, but not what was said about it in private', async () => {
    const { meera, threadId, storyId } = family
    const appa = await joinsAsAppa(world, family)
    must(await meera.call('confirmSpeaker', { turnId: storyId }))
    const kinds = must(await appa.call('seeThread', { threadId })).turns.map(({ kind }) => kind)
    expect(kinds).toEqual(['question', 'story'])
    must(await appa.call('play', { turnId: storyId }))
    expect(await appa.call('deleteTurn', { turnId: storyId })).toEqual(HIDDEN)
    expect(await appa.call('directShow', { turnId: storyId, status: 'off', keepScenes: [] })).toEqual(HIDDEN)
  })

  it('someone new joins without any of this', async () => {
    const { arjun, arjunId, meera, circle } = family
    const kamala = world.browser()
    must(await invite(arjun, circle, 'Kamala'))
    const person = must(await joins(kamala, await invitationFor(world, 'Kamala'), { password: PASSWORD }))
    expect(await memberSeenBy(meera.call, circle, person.id)).toMatchObject({
      invitedBy: { personId: arjunId, name: 'Arjun' },
      confirmed: null,
    })
    const letter = must(await writeTo(meera.call, circle, person, 'Welcome!'))
    expect(await goingTo(meera.call, letter.id)).toEqual({ Kamala: 'landed' })
    expect((await has(kamala)).letters).toEqual(['Welcome!'])
  })

  it('someone who asked Appa before, and then takes his place with the same account, needs nobody’s yes', async () => {
    const { arjun, circle, appaId, meera, threadId, storyId } = family
    must(await meera.call('leaveCircle', { circleId: circle.id }))
    const who = { kind: 'already_here', personId: appaId } as const
    must(await arjun('invite', { circleId: circle.id, email: 'meera@example.com', who }))
    await world.settle()
    const token = /\/join#([\w-]+)/.exec(world.email.sent.at(-1)?.text ?? '')?.[1] ?? ''
    must(await accepts(meera.call, token))
    expect(must(await meera.call('seeThread', { threadId })).turns).toHaveLength(3)
    const stranger = await newPerson(world, 'Diya')
    expect(await stranger.call('seeThread', { threadId })).toEqual(HIDDEN)
    must(await meera.call('reply', { threadId, said: REALLY }))
    must(await meera.call('deleteTurn', { turnId: storyId }))
  })
})
