import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newPerson, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { beforeAppaJoins, joinsAsAppa, saysIsThem } from '../support/confirming'
import { aFamily } from '../support/family'
import { letterWorld, seeLetters } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must } from '../support/people'
import { lends, lendVoice, seeVoice } from '../support/readings'
import { answerTo } from '../support/requests'

vi.setConfig({ testTimeout: 30_000 })
let world: LetterWorld
beforeEach(async () => {
  world = await letterWorld()
})
/** However odd a request is, it is never a fault of ours. */
afterEach(() => {
  expect(world.problems).toEqual([])
})

const asks = (call: Someone['call'], method: string, path: string, body = '') =>
  world.send(method, path, { cookie: world.cookieOf(call), 'content-type': 'application/json' }, body)

it('of two values with one name, the one that was checked is the one that is used', async () => {
  const { circle, meera } = await aFamily(world)
  const stranger = await newPerson(world, 'Somebody')
  const own = must(await startAlone(stranger.call, 'Mine'))
  const letter = `"to":"everyone","text":"Boo","mediaIds":[],"sendAs":"now"`
  const twice = (one: string, two: string) => `{"circleId":"${one}",${letter},"circleId":"${two}"}`
  expect((await asks(stranger.call, 'POST', '/letters', twice(own.id, circle.id))).status).toBe(404)
  await asks(stranger.call, 'POST', '/letters', twice(circle.id, own.id))
  await asks(stranger.call, 'POST', '/letters', `{"__proto__":{"circleId":"${circle.id}"},${letter}}`)
  expect(must(await seeLetters(meera.call)).items).toEqual([])
})

it('an address written in another way opens nothing more', async () => {
  const { circle, postId, threadId } = await aFamily(world)
  const stranger = await newPerson(world, 'Somebody')
  for (const [things, id] of Object.entries({ circles: circle.id, posts: postId, threads: threadId })) {
    for (const written of [id, id.toUpperCase(), `${id}%20`, `${id}%00`, id.replace('-', '%2D')]) {
      const { status } = await asks(stranger.call, 'GET', `/${things}/${written}`)
      expect([400, 404], `${things}/${written}`).toContain(status)
    }
  }
})

it('an id in capitals is the same id', async () => {
  const family = await beforeAppaJoins(world)
  const appa = await joinsAsAppa(world, family)
  const { circle } = family
  // SPEC 9.7: nobody says it of themselves, however they write who they are.
  expect
    .soft(await saysIsThem(appa.call, circle, appa.id.toUpperCase(), true))
    .toMatchObject({ error: 'invalid_request' })

  const mediaId = await lends(world, appa.call, [circle])
  must(await lendVoice(appa.call, mediaId, [{ id: circle.id.toUpperCase() as never }]))
  expect(must(await seeVoice(appa.call)).voice?.circles).toMatchObject([{ id: circle.id }])
})

it('a number that no database could hold is refused', async () => {
  const { arjun, storyId } = await aFamily(world)
  const answer = await answerTo(world, arjun, 'directShow', { turnId: storyId, status: 'off', keepScenes: [1e12] })
  expect(answer.status).toBe(400)
})

it('a name with a character that no database can keep is refused, whoever or whatever it is for', async () => {
  const { arjun, circle, meera } = await aFamily(world)
  const name = 'Ra\0man'
  const person = { name, callName: 'Appa', language: 'ta-IN' }
  for (const [what, input] of [
    ['updateProfile', { name, language: 'en-IN', city: null, timeZone: null, pictureId: null }],
    [
      'updateProfile',
      { name: 'Arjun', language: 'en-IN', city: { name, country: 'IN' }, timeZone: null, pictureId: null },
    ],
    ['startCircle', { name }],
    ['startCircle', { name: 'Raman family', teller: person }],
    ['changeCircle', { circleId: circle.id, name }],
    ['invite', { circleId: circle.id, who: { kind: 'new', ...person } }],
    ['changeRelationship', { circleId: circle.id, personId: meera.id, callName: name }],
    ['createChild', { circleId: circle.id, name, ageBand: '4-6', iAmTheirGuardian: true }],
  ] as const) {
    expect((await answerTo(world, arjun, what, input)).status, `${what} ${JSON.stringify(input)}`).toBe(400)
  }
})
