import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { relativeIn } from '../support/circles'
import { beforeAppaJoins, joinsAsAppa, saysIsThem } from '../support/confirming'
import type { Before, Joined } from '../support/confirming'
import { letterWorld, writeTo } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { createMemory, put, putsIn, seeMemory } from '../support/memories'
import type { Put } from '../support/memories'
import { must } from '../support/people'
import { writes } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000 })

let world: LetterWorld
let family: Before
let appa: Joined
/** Between Meera and Appa: both wait for her to say that it is him. */
let waiting: Put[]
let post: Put

beforeEach(async () => {
  world = await letterWorld()
  family = await beforeAppaJoins(world)
  appa = await joinsAsAppa(world, family)
  waiting = [put('letter', family.letterId), put('turn', family.storyId)]
  post = put('post', await writes(family.meera.call, 'Pongal at home', [family.circle]))
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

const says = async (isThem: boolean) => must(await saysIsThem(family.meera.call, family.circle, appa.id, isThem))
const gathers = async (call: Call, things: Put[]) =>
  must(await createMemory(call, { title: 'Pongal', things, circleIds: [family.circle.id] })).id
/** All of it but its id, so two can be compared. */
const look = async (call: Call, memoryId: string) => ({ ...must(await seeMemory(call, memoryId)), id: null })
const putsFor = async (call: Call, memoryId: string) => putsIn(must(await seeMemory(call, memoryId)))

it('a letter and a story that wait for Meera’s yes come and go with it, in her memory and in his own', async () => {
  const { meera } = family
  const hers = await gathers(meera.call, [post, ...waiting])
  expect(await putsFor(meera.call, hers)).toEqual([post, ...waiting])
  expect(await putsFor(appa.call, hers)).toEqual([post])
  for (const thing of waiting) {
    expect(await createMemory(appa.call, { title: 'Mine', things: [thing] })).toEqual({
      ok: false,
      error: 'invalid_request',
    })
  }

  await says(true)
  expect(await putsFor(appa.call, hers)).toEqual([post, ...waiting])
  const his = await gathers(appa.call, [post, ...waiting])
  expect(await putsFor(appa.call, his)).toEqual([post, ...waiting])

  await says(false)
  for (const id of [hers, his]) expect(await putsFor(appa.call, id)).toEqual([post])
  expect(await putsFor(meera.call, hers)).toEqual([post, ...waiting])
  await says(true)
  for (const id of [hers, his]) expect(await putsFor(appa.call, id)).toEqual([post, ...waiting])
})

it('Appa is never told that something waits: a memory looks to him as if nothing were hidden', async () => {
  const { meera } = family
  const plain = await gathers(meera.call, [post])
  const withLetter = await gathers(meera.call, [post, ...waiting.slice(0, 1)])
  const withStory = await gathers(meera.call, [post, ...waiting.slice(1)])
  const withBoth = await gathers(meera.call, [post, ...waiting])
  const nothingElse = await gathers(meera.call, waiting)
  const looksPlain = async () => {
    const seen = await look(appa.call, plain)
    expect(seen.someForOthers).toBe(false)
    for (const id of [withLetter, withStory, withBoth]) expect(await look(appa.call, id)).toEqual(seen)
    expect(await look(appa.call, nothingElse)).toEqual({ ...seen, things: [] })
  }
  await looksPlain()
  // After "Not them" as well, or he would learn that she had said it.
  await says(false)
  await looksPlain()
})

it('what is hidden for any other reason still shows as before, to him and to everybody else', async () => {
  const { arjun, arjunId, meera, circle } = family
  const kavya = await relativeIn(world, circle, 'Kavya')
  const toArjun = put('letter', must(await writeTo(meera.call, circle, { id: arjunId }, 'Is he well?')).id)
  const others = await gathers(meera.call, [post, toArjun])
  const both = await gathers(meera.call, [post, toArjun, ...waiting])
  const ids = [others, both]
  // Apart, so that one of them can't stand in for the other.
  for (const thing of waiting) ids.push(await gathers(meera.call, [post, thing]))

  const hints = async (call: Call) => Promise.all(ids.map(async (id) => (await look(call, id)).someForOthers))
  const everybodyElse = async () => {
    expect(await hints(meera.call)).toEqual([false, false, false, false])
    expect(await hints(arjun)).toEqual([false, true, true, true])
    expect(await hints(kavya.call)).toEqual([true, true, true, true])
  }
  await everybodyElse()
  expect((await hints(appa.call)).slice(0, 2)).toEqual([true, true])
  await says(true)
  await everybodyElse()
  expect(await hints(appa.call)).toEqual([true, true, false, false])
})
