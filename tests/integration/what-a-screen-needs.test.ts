import type { Input, Output } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { createLettersOut } from '../../web/src/flows/letters-out'
import { handedOver, VIEW_OPEN } from '../support/children'
import { leaveCircle, newPerson, relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { addSide, asks, cardsOf, gatheredFamily, says } from '../support/gatherings'
import {
  BERLIN,
  letterWorld,
  livesIn,
  removeLetter,
  seeLetter,
  sendLetter,
  takeBack,
  timelineOf,
  twoWriters,
  writeTo,
  writeToAll,
} from '../support/letters'
import type { LetterWorld, Writers } from '../support/letters'
import { must } from '../support/people'
import { block, NOT_FOUND, report } from '../support/safety'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

/** What screens had to guess before. None of it may tell anybody something that they couldn't see already. */
const SIGNED_OUT = { ok: false, error: 'sign_in_required' }
type Asks = Input<'seeEnvelopes'>
const envelopes = async (call: Call): Promise<Output<'seeEnvelopes'>> => must(await call('seeEnvelopes', {} as Asks))
const onTheWay = async (call: Call) => (await envelopes(call)).sentOnTheWay
const circlesOf = async (call: Call, letterId: string) =>
  must(await call('seeLetter', { letterId } as Input<'seeLetter'>)).circles

describe('letters', () => {
  let world: LetterWorld
  let family: Writers
  let kavya: Someone
  beforeEach(async () => {
    world = await letterWorld('2027-01-10T06:30:00.000Z')
    family = await twoWriters(world)
    kavya = await relativeIn(world, family.circle, 'Kavya')
    await livesIn(kavya.call, 'Kavya', BERLIN)
  })

  describe('say which circle they are in', () => {
    it('when everybody there has them, wherever they are read', async () => {
      const { arjun, meera, circle } = family
      const { id } = must(await writeToAll(arjun.call, circle, 'The mangoes came.'))
      for (const { call } of [arjun, meera, kavya]) {
        expect(await circlesOf(call, id)).toEqual([circle.id])
        expect((await timelineOf(call)).items[0]?.letter).toMatchObject({ circles: [circle.id] })
      }
    })

    it('but not when it is for one person, because no circle has it', async () => {
      const { arjun, meera, circle } = family
      const { id } = must(await writeTo(arjun.call, circle, meera, 'Only for you'))
      for (const { call } of [arjun, meera]) expect(await circlesOf(call, id)).toEqual([])
      expect(await seeLetter(kavya.call, id)).toEqual(NOT_FOUND)
    })

    it('and not to whoever has left', async () => {
      const { arjun, meera, circle } = family
      const { id } = must(await writeToAll(meera.call, circle, 'The mangoes came.'))
      must(await leaveCircle(meera.call, circle))
      expect(await circlesOf(meera.call, id)).toEqual([])
      expect(await circlesOf(arjun.call, id)).toEqual([circle.id])
    })

    it('and nothing to an outsider, after a block, or without an account', async () => {
      const { arjun, meera, circle } = family
      const { id } = must(await writeToAll(arjun.call, circle, 'The mangoes came.'))
      const stranger = await newPerson(world, 'Ravi')
      must(await block(meera.call, arjun))
      for (const { call } of [stranger, meera]) expect(await seeLetter(call, id)).toEqual(NOT_FOUND)
      expect(await seeLetter(world.browser(), id)).toEqual(SIGNED_OUT)
    })
  })

  describe('on their way', () => {
    /** The page that a link leads to. It must never be empty while there is a number, or the other way round. */
    const listed = async (call: Call) => {
      const flow = createLettersOut(call)
      await flow.open()
      const now = flow.now()
      flow.close()
      return now.show === 'ready' ? now.data.letters.length : null
    }
    const agrees = async (call: Call, count: number) => {
      expect(await listed(call)).toBe(count)
      expect(await onTheWay(call)).toBe(count === 0 ? undefined : count)
    }

    it('are counted for whoever wrote them, as their list has them, until the last has landed', async () => {
      const { arjun, meera, circle } = family
      await agrees(arjun.call, 0)
      must(await writeToAll(arjun.call, circle, 'By post', 'post'))
      must(await writeTo(arjun.call, circle, meera, 'By post too', 'post'))
      must(await writeTo(arjun.call, circle, meera, 'There already'))
      await agrees(arjun.call, 2)
      world.clock.pass({ days: 60 })
      await agrees(arjun.call, 0)
    })

    it('are no longer counted once taken back, or when nobody can get them any more', async () => {
      const { arjun, meera, circle } = family
      const [first, second] = [
        must(await writeTo(arjun.call, circle, kavya, 'One', 'post')),
        must(await writeTo(arjun.call, circle, meera, 'Two', 'post')),
      ]
      must(await takeBack(arjun.call, first.id))
      await agrees(arjun.call, 1)
      must(await leaveCircle(meera.call, circle))
      await agrees(arjun.call, 0)
      expect(must(await seeLetter(arjun.call, second.id)).id).toBe(second.id)
    })

    it('are no longer counted once they removed their own copy', async () => {
      const { arjun, circle } = family
      const { id } = must(await writeTo(arjun.call, circle, kavya, 'One', 'post'))
      const removed = await removeLetter(arjun.call, id)
      await agrees(arjun.call, removed.ok ? 0 : 1)
    })

    it('are nothing that anybody else hears of', async () => {
      const { arjun, meera, circle } = family
      must(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, text: 'A surprise', sendAs: 'post' }))
      const stranger = await newPerson(world, 'Ravi')
      for (const { call } of [meera, kavya, stranger]) expect(await envelopes(call)).not.toHaveProperty('sentOnTheWay')
      must(await block(meera.call, arjun))
      expect(await envelopes(meera.call)).toEqual({ items: [], next: null })
      // As before: the sender's own list doesn't change by it either.
      await agrees(arjun.call, 1)
      expect(await world.browser()('seeEnvelopes', {})).toEqual(SIGNED_OUT)
    })
  })
})

it('the view of a child has none of this', async () => {
  const { phone } = await handedOver(await createWorld())
  expect(await phone('seeEnvelopes', {})).toEqual(VIEW_OPEN)
})

describe('the newest thing on a card', () => {
  const latestFor = async (call: Call, family: Awaited<ReturnType<typeof gatheredFamily>>) =>
    (await cardsOf(call, family.circle))[0]?.gathering?.latest

  it('says when it is a side, and still that it is a story, for an app from before', async () => {
    const family = await gatheredFamily()
    const { arjun, meera, appa, paati, threadId } = family
    for (const { call } of [arjun, meera, appa, paati]) {
      const story = await latestFor(call, family)
      expect(story).toMatchObject({ kind: 'story' })
      expect(story).not.toHaveProperty('isSide')
    }
    const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
    for (const { call } of [arjun, meera, appa, paati])
      expect(await latestFor(call, family)).toMatchObject({ turnId: side.id, kind: 'story', isSide: true })
  })

  it('is no side when somebody asked further, and that was answered', async () => {
    const family = await gatheredFamily()
    const { arjun, meera, paati, circle, threadId } = family
    must(await addSide(paati.call, threadId, 'I had no umbrella.'))
    const [card] = await cardsOf(arjun.call, circle)
    const { thread } = must(
      await asks(arjun.call, circle, paati, 'And you?', { gatheringId: card?.gathering?.gatheringId }),
    )
    const told = await says(paati.call, thread.id, 'I waited.')
    must(await arjun.call('confirmSpeaker', { turnId: told.id }))
    await family.world.settle()
    for (const { call } of [arjun, meera]) {
      const latest = await latestFor(call, family)
      expect(latest).toMatchObject({ kind: 'story', threadId: thread.id })
      expect(latest).not.toHaveProperty('isSide')
    }
  })

  it('gives no hint of a story that somebody may not hear', async () => {
    const family = await gatheredFamily()
    const { meera, appa, paati, threadId, storyId, circle } = family
    must(await addSide(paati.call, threadId, 'I had no umbrella.'))
    // Whoever hears nothing of the first thread reads the side as a story like any other.
    const [card] = await cardsOf(meera.call, circle)
    for (const id of [card?.turn?.turnId ?? '', storyId]) must(await report(meera.call, { kind: 'turn', id }))
    const only = await latestFor(meera.call, family)
    expect(only).toMatchObject({ kind: 'story', from: { name: 'Kamala' } })
    expect(only).not.toHaveProperty('isSide')
    // And whoever blocked its teller doesn't hear that there is a side.
    must(await block(appa.call, paati))
    expect(await latestFor(appa.call, family)).not.toHaveProperty('isSide')
    const stranger = await newPerson(family.world, 'Ravi')
    expect(await stranger.call('seeCircleTimeline', { circleId: circle.id })).toEqual(NOT_FOUND)
  })
})
