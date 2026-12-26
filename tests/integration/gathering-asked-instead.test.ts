import { expect, it, vi } from 'vitest'
import type { PersonId } from '@anvaya/shared'
import { asks, gatheredFamily, handOver, refusalOf, waitedFor } from '../support/gatherings'
import type { GatheredFamily } from '../support/gatherings'
import { must } from '../support/people'
import { block } from '../support/safety'

vi.setConfig({ testTimeout: 30_000 })

const askAppa = async ({ arjun, appa, circle }: GatheredFamily) =>
  must(await asks(arjun.call, circle, appa, 'Who taught you to swim?')).thread.id

/** Lakshmi is in the circle, and has never signed in. */
async function lakshmiIn({ world, circle }: GatheredFamily): Promise<{ id: PersonId }> {
  const { rows } = await world.db.query<{ id: PersonId }>(
    `with elder as (insert into person (name, language) values ('Lakshmi', 'ta-IN') returning id)
     insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from elder returning person_id as id`,
    [circle.id],
  )
  const [lakshmi] = rows
  if (!lakshmi) throw new Error('Nobody was added')
  return lakshmi
}

it('while the question is still checked for the second, it waits for the first, and then for the second', async () => {
  const family = await gatheredFamily()
  const { world, arjun, meera, appa, paati, circle } = family
  const first = await askAppa(family)
  // The same words were looked at before, and that is remembered.
  await world.db.query('delete from safety_look')
  world.safety.broken.add('look')
  const { thread } = must(await handOver(arjun.call, first, meera))
  for (const { call } of [arjun, appa]) expect(await waitedFor(call, circle, first)).toEqual(['Raman'])
  // It is on its way, so nobody else is asked as well.
  expect(refusalOf(await handOver(arjun.call, first, paati))).toBe('not_waiting')
  world.safety.broken.clear()
  await world.db.query(`update safety_check set next_try_at = now() where status = 'waiting'`)
  await world.tick()
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Meera'])
  expect(await waitedFor(meera.call, circle, thread.id)).toEqual(['Meera'])
  expect(await waitedFor(appa.call, circle, first)).toEqual([])
})

it('a link that ended can’t bring an answer, so the first is waited for, and a new link or somebody else can', async () => {
  const family = await gatheredFamily()
  const { world, arjun, meera, circle } = family
  const lakshmi = await lakshmiIn(family)
  const first = await askAppa(family)
  const { thread } = must(await handOver(arjun.call, first, lakshmi, true))
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Lakshmi'])
  await world.db.query('update link set expires_at = now() where thread_id = $1', [thread.id])
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Raman'])
  expect(must(await handOver(arjun.call, first, lakshmi, true)).thread.id).toBe(thread.id)
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Lakshmi'])
  must(await arjun.call('cancelLink', { threadId: thread.id }))
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Raman'])
  must(await handOver(arjun.call, first, meera))
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Meera'])
})

it('an invitation that was declined brings nobody, so the first is waited for again', async () => {
  const family = await gatheredFamily()
  const { world, arjun, circle } = family
  const lakshmi = await lakshmiIn(family)
  const first = await askAppa(family)
  const who = { kind: 'already_here', personId: lakshmi.id } as const
  must(await arjun.call('invite', { circleId: circle.id, who }))
  must(await handOver(arjun.call, first, lakshmi))
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Lakshmi'])
  await world.db.query('update invitation set declined_at = now() where person_id = $1', [lakshmi.id])
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Raman'])
})

it('that the second blocked whoever asked can’t be told from who is waited for', async () => {
  const family = await gatheredFamily()
  const { arjun, meera, appa, circle } = family
  const first = await askAppa(family)
  must(await handOver(arjun.call, first, meera))
  must(await block(meera.call, arjun))
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Meera'])
  expect(await waitedFor(appa.call, circle, first)).toEqual([])
})
