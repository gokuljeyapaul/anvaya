import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { leaveCircle, relativeIn, setRole, startAlone, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { letterWorld, livesIn, sendLetter, SINGAPORE, twoWriters, writeTo, writeToAll } from '../support/letters'
import type { LetterWorld, Writers } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { opens, sends } from '../support/media'
import { createMemory, deleteMemory, put, putsIn, seeMemory } from '../support/memories'
import type { Put } from '../support/memories'
import { must } from '../support/people'
import { createPost, joins, seePost, writes } from '../support/timelines'

const INVALID = { ok: false, error: 'invalid_request' }

let world: LetterWorld
let family: Writers
let kavya: Someone
let cousins: Writers['circle']

/** Arjun and Meera are in both circles, and so is Kavya. */
beforeEach(async () => {
  world = await letterWorld()
  family = await twoWriters(world)
  cousins = must(await startAlone(family.arjun.call, 'Cousins'))
  await joins(world, cousins, family.meera)
  kavya = await relativeIn(world, cousins, 'Kavya')
  await joins(world, family.circle, kavya)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const make = async (things: Put[], circles: Writers['circle'][]) =>
  must(await createMemory(family.arjun.call, { title: 'Summer', things, circleIds: circles.map(({ id }) => id) })).id
const look = async ({ call }: Someone, id: string) => {
  const memory = must(await seeMemory(call, id))
  return { puts: putsIn(memory), someForOthers: memory.someForOthers }
}

it('when its owner leaves a circle, what they saw only there is in the memory for nobody, though others still see it', async () => {
  const { arjun, meera, circle } = family
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const onlyThere = put('post', await writes(meera.call, 'The beach', [circle]))
  const inBoth = put('post', await writes(meera.call, 'The hills', [circle, cousins]))
  const own = put('post', await writes(arjun.call, 'My own day', [circle, cousins]))
  const letter = put('letter', must(await writeTo(meera.call, circle, arjun, 'For you')).id)
  const things = [onlyThere, inBoth, own, letter]
  const id = await make(things, [cousins])
  expect(await look(arjun, id)).toEqual({ puts: things, someForOthers: false })
  expect(await look(kavya, id)).toEqual({ puts: things.slice(0, 3), someForOthers: true })

  must(await leaveCircle(arjun.call, circle))
  // His letter came to him, so it stays his.
  expect(await look(arjun, id)).toEqual({ puts: [inBoth, own, letter], someForOthers: false })
  expect(await look(meera, id)).toEqual({ puts: [inBoth, own, letter], someForOthers: false })
  expect(await look(kavya, id)).toEqual({ puts: [inBoth, own], someForOthers: true })
  for (const { call } of [meera, kavya]) must(await seePost(call, onlyThere.id))
})

it('nothing hints at a thing its owner lost, even to somebody who can see nothing else in it', async () => {
  const { arjun, meera, circle } = family
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const neighbour = await relativeIn(world, cousins, 'Ravi')
  const id = await make([put('post', await writes(meera.call, 'The beach', [circle]))], [cousins])
  expect(await look(neighbour, id)).toEqual({ puts: [], someForOthers: true })
  must(await leaveCircle(arjun.call, circle))
  for (const one of [arjun, neighbour, meera]) expect(await look(one, id)).toEqual({ puts: [], someForOthers: false })
})

it('a letter to everyone that has reached only some is shown to those, and to the others once it lands', async () => {
  const { arjun, meera, circle } = family
  await livesIn(meera.call, 'Meera', ['Chennai', 'IN', 'Asia/Kolkata'])
  await livesIn(kavya.call, 'Kavya', SINGAPORE)
  const { id: letterId, deliveries } = must(await writeToAll(arjun.call, circle, 'A secret letter', 'post'))
  const landing = (person: Someone) =>
    Date.parse(deliveries?.find(({ person: { personId } }) => personId === person.id)?.landsAt ?? '')
  expect(landing(meera)).toBeLessThan(landing(kavya))
  const letter = put('letter', letterId)
  const wish = { title: 'Letters', things: [letter] }
  expect(await createMemory(arjun.call, wish)).toEqual(INVALID)

  const minutesUntil = (person: Someone) => (landing(person) - world.clock.now().getTime()) / 60_000 + 1
  world.clock.pass({ minutes: minutesUntil(meera) })
  await world.tick()
  // It has landed with somebody, so it can't be taken back any more.
  const id = await make([letter], [circle])
  for (const one of [arjun, meera]) expect(await look(one, id)).toEqual({ puts: [letter], someForOthers: false })
  expect(await look(kavya, id)).toEqual({ puts: [], someForOthers: true })
  const seen = JSON.stringify(must(await seeMemory(kavya.call, id)))
  for (const secret of ['A secret letter', letterId]) expect(seen).not.toContain(secret)
  expect(await createMemory(kavya.call, wish)).toEqual(INVALID)

  world.clock.pass({ minutes: minutesUntil(kavya) })
  await world.tick()
  expect(await look(kavya, id)).toEqual({ puts: [letter], someForOthers: false })
  must(await createMemory(kavya.call, wish))
})

describe('a file has one place', () => {
  it('so one in a memory can go in nothing else', async () => {
    const { arjun, meera, circle } = family
    const mediaId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
    const id = await make([put('media', mediaId)], [circle])
    const mediaIds = [mediaId]
    expect(await createPost(arjun.call, { text: 'Look', mediaIds, circleIds: [circle.id] })).toEqual(INVALID)
    expect(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, mediaIds })).toEqual(INVALID)
    const profile = { name: 'Arjun', language: 'en-IN', city: null, timeZone: null, pictureId: mediaId }
    expect(await updateProfile(arjun.call, profile)).toEqual(INVALID)
    expect(await opens(world, meera.call, mediaId)).not.toBeNull()
    must(await deleteMemory(arjun.call, id))
    await world.settle()
    expect(world.files.stored.size).toBe(0)
  })
})
