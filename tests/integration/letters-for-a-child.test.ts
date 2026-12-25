import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChild, NOT_FOUND, openView, removeChild, updateChild, VIEW_OPEN } from '../support/children'
import type { Child } from '../support/children'
import { newPerson, setRole } from '../support/circles'
import { asPrinted, everything } from '../support/housekeeping'
import {
  circleTimelineOf,
  letterWorld,
  seeEnvelopes,
  seeLetter,
  seeLetters,
  sendLetter,
  timelineOf,
  twoWriters,
} from '../support/letters'
import type { LetterWorld, Writers, Written } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { createMemory, put, seeMemory } from '../support/memories'
import { must } from '../support/people'
import { answerTo, everythingIn } from '../support/requests'

vi.setConfig({ testTimeout: 30_000 })

let world: LetterWorld
let family: Writers
let child: Child
beforeEach(async () => {
  world = await letterWorld()
  family = await twoWriters(world)
  child = must(await createChild(family.arjun.call, family.circle))
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const writes = async (more: Written = {}) => {
  const letter = { to: { personId: family.meera.id }, text: 'She drew you a mango', forChildId: child.id, ...more }
  return must(await sendLetter(family.arjun.call, family.circle, letter))
}
const OTHERS_SEE = { name: 'Kuttima' }
const envelopesOf = async () => must(await seeEnvelopes(family.meera.call)).items

describe('a letter for a child', () => {
  it('is from the adult, and says the nickname to its reader, and the id to the adult alone', async () => {
    const { arjun, meera, circle } = family
    // Only what is for everyone shows on the circle's timeline.
    const own = await writes({ to: 'everyone' })
    expect(own).toMatchObject({ from: { personId: arjun.id, name: 'Arjun' } })
    expect(own.forChild).toEqual({ name: 'Kuttima', childId: child.id })
    expect(must(await seeLetter(arjun.call, own.id))).toEqual(own)

    const { items } = await timelineOf(meera.call)
    const seen = [
      must(await seeLetter(meera.call, own.id)),
      must(await seeLetters(meera.call)).items[0],
      items[0]?.letter,
      (await circleTimelineOf(meera.call, circle)).items[0]?.letter,
    ]
    for (const letter of seen) expect(letter?.forChild).toEqual(OTHERS_SEE)
    expect(items[0]?.from.name).toBe('Arjun')
    // With its quotes, because a random id can hold 4-6 as well.
    for (const secret of [child.id, child.ageBand]) {
      expect(JSON.stringify([seen, items])).not.toContain(JSON.stringify(secret))
    }
  })

  it('says it on the envelope, and nothing more of the child or the letter', async () => {
    const { arjun } = family
    const { id } = await writes({ sendAs: 'post' })
    const [envelope] = await envelopesOf()
    expect(envelope).toEqual({
      id,
      from: { personId: arjun.id, name: 'Arjun' },
      forChild: OTHERS_SEE,
      onItsWay: true,
      landsOn: expect.any(String) as unknown,
    })
    must(await updateChild(arjun.call, child.id, { name: 'Ammu', ageBand: '7-9' }))
    expect((await envelopesOf())[0]?.forChild).toEqual({ name: 'Ammu' })
  })

  it('says it inside a memory too', async () => {
    const { arjun, meera, circle } = family
    const { id } = await writes()
    const memory = { title: 'Mangoes', things: [put('letter', id)], circleIds: [circle.id] }
    const made = must(await createMemory(arjun.call, memory))
    expect(must(await seeMemory(meera.call, made.id)).things[0]?.letter?.forChild).toEqual(OTHERS_SEE)
  })

  it('says nothing of a child when it is for nobody in particular', async () => {
    await writes()
    const { id } = await writes({ forChildId: undefined, sendAs: 'post' })
    expect(must(await seeLetter(family.arjun.call, id))).not.toHaveProperty('forChild')
    expect((await envelopesOf())[0]).not.toHaveProperty('forChild')
  })

  it('loses the nickname when the profile goes, on its way and in hand', async () => {
    const { arjun, meera } = family
    const landed = await writes()
    const coming = await writes({ sendAs: 'post' })
    must(await removeChild(arjun.call, child.id))
    expect((await envelopesOf()).map(({ id }) => id)).toEqual([coming.id])
    expect((await envelopesOf())[0]).not.toHaveProperty('forChild')
    for (const call of [arjun.call, meera.call]) {
      const letter = must(await seeLetter(call, landed.id))
      expect(letter.text).toBe('She drew you a mango')
      expect(letter).not.toHaveProperty('forChild')
    }
    world.clock.pass({ days: 8 })
    expect(must(await seeLetter(meera.call, coming.id))).not.toHaveProperty('forChild')
    expect(asPrinted(await everything(world))).not.toContain('Kuttima')
  })

  it('cannot be sent from a phone in the child’s own hand', async () => {
    must(await openView(family.arjun.call, child.id))
    const letter = { to: 'everyone', text: 'Hello', forChildId: child.id } as const
    expect(await sendLetter(family.arjun.call, family.circle, letter)).toEqual(VIEW_OPEN)
  })
})

it('somebody else’s child sounds just like one that never was, and nothing is sent or used up', async () => {
  const { arjun, meera, circle } = family
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const gone = must(await createChild(meera.call, circle))
  must(await removeChild(meera.call, gone.id))
  const picture = await sends(world, meera.call, jpeg(), { contentType: 'image/jpeg' })
  const letter = { circleId: circle.id, to: 'everyone', text: 'Look', mediaIds: [picture], sendAs: 'now' }
  const before = await everything(world)
  const hears = async (forChildId: string) =>
    everythingIn(await answerTo(world, meera.call, 'sendLetter', { ...letter, forChildId }))
  const never = await hears(crypto.randomUUID())
  expect(never).toMatchObject({ status: 404 })
  for (const theirs of [child.id, gone.id]) expect(await hears(theirs)).toEqual(never)
  expect(await everything(world)).toEqual(before)
  must(await sendLetter(meera.call, circle, { to: 'everyone', text: 'Look', mediaIds: [picture] }))
  // Whoever isn't in the circle hears nothing else, whosever child they name.
  const suresh = await newPerson(world, 'Suresh')
  for (const forChildId of [child.id, crypto.randomUUID()]) {
    expect(await sendLetter(suresh.call, circle, { to: 'everyone', text: 'Hi', forChildId })).toEqual(NOT_FOUND)
  }
})
