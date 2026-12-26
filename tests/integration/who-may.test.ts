import type { Action, PersonId, ThingKind } from '@anvaya/shared'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createCan } from '../../api/src/access/can'
import { newPerson, relativeIn, removeMember, setRole } from '../support/circles'
import { removeLetter, writeTo } from '../support/letters'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'

vi.setConfig({ hookTimeout: 60_000 })

/**
 * The first of two checks on every request. Most changes ask again when they begin, so a mistake here could go
 * unnoticed until that second check is gone too.
 */
type Name = 'Arjun' | 'Meera' | 'Appa' | 'Kavya' | 'Ravi' | 'Suresh'
const people = {} as Record<Name, PersonId>
const things: Record<string, [ThingKind, string]> = {}
let may: (action: Action, thing: string) => Promise<string[]>

beforeAll(async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const meera = await relativeIn(world, circle, 'Meera')
  const kavya = await relativeIn(world, circle, 'Kavya')
  const ravi = await relativeIn(world, circle, 'Ravi')
  const suresh = await newPerson(world, 'Suresh')
  must(await setRole(arjun, circle, kavya.id, 'core'))
  const me = must(await arjun('seeProfile', {})).id
  const elder = appaIn(circle)
  const ids = { Arjun: me, Meera: meera.id, Appa: elder, Kavya: kavya.id, Ravi: ravi.id, Suresh: suresh.id }
  Object.assign(people, ids)

  const asks = async (call: typeof arjun, tellerId: PersonId) =>
    must(await ask(call, { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: false })).thread.id
  things.circle = ['circle', circle.id]
  things['what Arjun asked Appa'] = ['thread', await asks(arjun, people.Appa)]
  things['what Kavya asked Appa'] = ['thread', await asks(kavya.call, people.Appa)]
  things['what Arjun asked Ravi'] = ['thread', await asks(arjun, ravi.id)]
  const letter = async () => must(await writeTo(arjun, circle, meera, 'The mangoes came.')).id
  things['a letter from Arjun'] = ['letter', await letter()]
  const removed = await letter()
  things['one he has removed'] = ['letter', removed]
  must(await removeLetter(arjun, removed))
  // Kavya ran the circle with him, and Ravi was only asked something.
  for (const gone of [kavya, ravi]) must(await removeMember(arjun, circle, gone.id))

  const can = createCan({
    query: async <Row>(sql: string, params: readonly unknown[] = []) =>
      (await world.db.query<Row>(sql, [...params])).rows,
    transaction: () => Promise.reject(new Error('Looking changes nothing')),
  })
  may = async (action, name) => {
    const [kind, id] = things[name] ?? ['circle', '']
    const allowed: string[] = []
    for (const [who, personId] of Object.entries(people)) {
      if (await can({ kind: 'member', personId }, action, { kind, id })) allowed.push(who)
    }
    return allowed
  }
})

const EVERYONE = ['Arjun', 'Meera', 'Appa']
describe('Kavya ran the circle and Ravi was asked something, and both have left. Suresh never was in it', () => {
  it.each<[Action, string, string[]]>([
    ['see_circle', 'circle', EVERYONE],
    ['ask', 'circle', EVERYONE],
    ['send_letter', 'circle', EVERYONE],
    ['ask_for_reading', 'circle', EVERYONE],
    ['invite', 'circle', ['Arjun']],
    ['add_member', 'circle', ['Arjun']],
    ['remove_member', 'circle', ['Arjun']],
    ['change_member', 'circle', ['Arjun']],
    ['set_role', 'circle', ['Arjun']],
    ['set_member_city', 'circle', ['Arjun']],
    ['correct_member', 'circle', ['Arjun']],
    ['rename_circle', 'circle', ['Arjun']],
    ['close_circle', 'circle', ['Arjun']],
    ['add_child', 'circle', ['Arjun']],
    ['cancel_link', 'what Arjun asked Appa', ['Arjun']],
    ['confirm_speaker', 'what Arjun asked Appa', ['Arjun']],
    ['reply', 'what Arjun asked Appa', ['Arjun', 'Appa']],
    ['hear', 'what Arjun asked Appa', ['Arjun', 'Appa']],
    ['cancel_link', 'what Kavya asked Appa', []],
    ['confirm_speaker', 'what Kavya asked Appa', []],
    ['reply', 'what Kavya asked Appa', ['Appa']],
    ['direct_show', 'what Kavya asked Appa', ['Appa']],
    ['rename_thread', 'what Kavya asked Appa', ['Appa']],
    ['rename_thread', 'what Arjun asked Appa', ['Arjun', 'Appa']],
    ['hear', 'what Kavya asked Appa', ['Appa']],
    ['reply', 'what Arjun asked Ravi', ['Arjun']],
    ['direct_show', 'what Arjun asked Ravi', ['Arjun']],
    ['hear', 'what Arjun asked Ravi', ['Arjun']],
    ['take_back_letter', 'a letter from Arjun', ['Arjun']],
    ['take_back_letter', 'one he has removed', []],
  ])('%s, %s: %j', async (action, thing, who) => {
    expect(await may(action, thing)).toEqual(who)
  })
})
