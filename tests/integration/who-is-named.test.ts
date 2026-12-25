import { contract, Named } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { removeMember, send } from '../support/circles'
import { closeAccount } from '../support/closing'
import { aFamily } from '../support/family'
import type { Family } from '../support/family'
import type { List } from '../support/home'
import { appaIn, ARJUN, arjunIn, authorOf, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

interface Thread {
  askedBy: Named
  teller: Named
  turns: object[]
}
type Schema = Record<string, unknown>

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

/** Whoever looks there is a child or has no account, or the helper says it aloud. They only get to know a name. */
const NAME_ONLY = ['seeQuestion', 'seeInvitation', 'seeChildStories', 'seeChildStory', 'previewForChild']
const isForNamesOnly = (name: string, path: string) => NAME_ONLY.includes(name) || /^\/(child|helper)\b/.test(path)

/** Every named field at any depth. */
function fieldsIn(part: unknown): [string, Schema][] {
  if (typeof part !== 'object' || part === null) return []
  const { properties = {} } = part as { properties?: Record<string, Schema> }
  return [...Object.entries(properties), ...Object.values(part).flatMap(fieldsIn)]
}

it('says who somebody is in one way, everywhere', () => {
  const plain = (schema: object) => JSON.stringify(schema).replace(/"\$schema":"[^"]*",?/, '')
  const jsonOf = (type: unknown) => z.toJSONSchema(type as z.ZodType, { io: 'output' })
  const one = plain(jsonOf(Named))
  const wrong = Object.entries<Endpoint>(contract)
    .filter(([name, { path }]) => !isForNamesOnly(name, path))
    .flatMap(([name, { output }]) =>
      fieldsIn(jsonOf(output)).flatMap(([field, schema]) => {
        if (['authorId', 'tellerId', 'askerId'].includes(field)) return [`${name}: ${field}`]
        if (!['author', 'owner', 'from', 'to', 'person', 'teller', 'askedBy', 'invitedBy'].includes(field)) return []
        // It may also be null as a whole.
        return plain(schema).includes(one) ? [] : [`${name}: ${field}`]
      }),
    )
  // `join` and a few others answer with somebody themselves, which is more than who they are.
  const isThemselves = (one: string) => one.endsWith(': person') && !one.startsWith('seeLetter')
  expect([...new Set(wrong)].filter((one) => !isThemselves(one))).toEqual([])
})

let world: World
let family: Family
beforeEach(async () => {
  world = await createWorld()
  family = await aFamily(world)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const seeThread = async () => must(await send<Thread>(family.meera.call, 'seeThread', { threadId: family.threadId }))
const seeCard = async () => {
  const input = { circleId: family.circle.id }
  return must(await send<List<Thread>>(family.meera.call, 'seeThreads', input)).items[0]
}

it('a thread names whoever asked and told, also after he left the circle', async () => {
  const { arjun, circle } = family
  const people = {
    askedBy: { personId: arjunIn(circle), name: 'Arjun' },
    teller: { personId: appaIn(circle), name: 'Raman' },
  }
  const isRight = async () => {
    const thread = await seeThread()
    expect(thread).toMatchObject(people)
    expect(thread.turns.slice(0, 2).map(authorOf)).toEqual([people.askedBy, people.teller])
    expect(await seeCard()).toMatchObject(people)
  }
  await isRight()
  must(await removeMember(arjun, circle, appaIn(circle)))
  await isRight()
})

it('and leaves the name empty once an account has closed', async () => {
  const { arjun, circle } = family
  must(await send(arjun, 'changeMember', { circleId: circle.id, personId: family.meera.id, role: 'core' }))
  must(await send(arjun, 'changeMember', { circleId: family.cousins.id, personId: family.meera.id, role: 'core' }))
  const askedBy = { personId: arjunIn(circle), name: null }
  must(await closeAccount(arjun, { password: ARJUN.password }))
  await world.settle()
  const thread = await seeThread()
  expect(thread).toMatchObject({ askedBy, teller: { name: 'Raman' } })
  expect(thread.turns.slice(0, 1).map(authorOf)).toEqual([askedBy])
  expect(await seeCard()).toMatchObject({ askedBy })
})
