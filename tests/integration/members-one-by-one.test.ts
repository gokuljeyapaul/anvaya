import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { leaveCircle, membersOf, newPerson, relativeIn, send, setRole, startAlone } from '../support/circles'
import type { Relative, Someone } from '../support/circles'
import type { List } from '../support/home'
import { appaIn, arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const MADURAI = { city: { name: 'Madurai', country: 'IN' }, timeZone: 'Asia/Kolkata' }

let world: World
let arjun: Call
let circle: Circle
let meera: Someone
beforeEach(async () => {
  world = await createWorld()
  ;({ arjun, circle } = await arjunStartsACircle(world))
  meera = await relativeIn(world, circle, 'Meera')
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

const seeMembers = (call: Call) => send<List<Relative>>(call, 'seeMembers', { circleId: circle.id })
const seeMember = (call: Call, personId: string) => send<Relative>(call, 'seeMember', { circleId: circle.id, personId })
const change = (call: Call, personId: string, what: object) =>
  send<Relative>(call, 'changeMember', { circleId: circle.id, personId, ...what })

it('the members are a list, and each can be asked for alone, as the circle itself shows them', async () => {
  for (const { call } of [{ call: arjun }, meera]) {
    const inside = await membersOf(call, circle)
    expect(inside).toHaveLength(3)
    expect(must(await seeMembers(call))).toEqual({ items: inside, next: null })
    for (const one of inside) expect(must(await seeMember(call, one.id))).toEqual(one)
  }
})

it('nobody outside learns who is in it, and nobody inside learns who is not', async () => {
  const suresh = await newPerson(world, 'Suresh')
  must(await startAlone(suresh.call, 'Others'))
  expect(await seeMembers(suresh.call)).toEqual(HIDDEN)
  for (const id of [meera.id, suresh.id, crypto.randomUUID()]) expect(await seeMember(suresh.call, id)).toEqual(HIDDEN)
  for (const id of [suresh.id, crypto.randomUUID()]) expect(await seeMember(meera.call, id)).toEqual(HIDDEN)
  must(await leaveCircle(meera.call, circle))
  expect(await seeMember(arjun, meera.id)).toEqual(HIDDEN)
})

it('a change with one part that is refused changes nothing at all', async () => {
  const appaId = appaIn(circle)
  // Appa hasn't joined: his city may be set, but he can't be a core member yet.
  expect(await change(arjun, appaId, { ...MADURAI, role: 'core' })).toEqual({ ok: false, error: 'must_join_first' })
  // Meera has: she can be a core member, but says herself where she lives.
  expect(await change(arjun, meera.id, { ...MADURAI, role: 'core' })).toEqual(INVALID)
  for (const id of [appaId, meera.id]) {
    expect(must(await seeMember(arjun, id))).toMatchObject({ role: 'member', city: null })
  }
})

it('a change leaves alone what it doesn’t name', async () => {
  const appaId = appaIn(circle)
  must(await change(arjun, appaId, MADURAI))
  const before = must(await seeMember(arjun, appaId))
  must(await change(arjun, appaId, { role: 'member' }))
  expect(must(await seeMember(arjun, appaId))).toEqual(before)
  expect(before).toMatchObject({ city: MADURAI.city })
})

it('an ordinary member can’t tell a change they may not make from somebody who isn’t there', async () => {
  for (const what of [{ role: 'core' }, MADURAI, { ...MADURAI, role: 'core' }, {}]) {
    for (const id of [appaIn(circle), meera.id, crypto.randomUUID()]) {
      expect(await change(meera.call, id, what)).toEqual(HIDDEN)
    }
  }
  must(await setRole(arjun, circle, meera.id, 'core'))
  expect(await change(meera.call, crypto.randomUUID(), { role: 'core' })).toEqual(HIDDEN)
})
