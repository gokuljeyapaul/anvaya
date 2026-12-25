import { expect, it } from 'vitest'
import { membersOf, PASSWORD } from '../support/circles'
import { closeCircle } from '../support/closing'
import { has, writeTo } from '../support/letters'
import { must } from '../support/people'
import { mark, NOT_FOUND, postOf, report, safeFamily, takeBackReport } from '../support/safety'
import { seePost, seesIn, writes } from '../support/timelines'

const FALSELY = ['intimate', 'child_sexual'] as const

it.each(FALSELY)('one false report as %s doesn’t keep a post from the others, nor move it', async (category) => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  const id = await writes(arjun.call, 'The house is sold', [circle])
  await writes(arjun.call, 'We moved', [circle])
  must(await report(meera.call, postOf(id), category))
  await world.settle()
  await world.tick()
  expect(await seesIn(appa.call, circle)).toEqual(['We moved', 'The house is sold'])
  expect(must(await seePost(arjun.call, id))).not.toHaveProperty('check')
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  must(await report(appa.call, postOf(id)))
  await world.settle()
  await world.tick()
  expect(await seePost(arjun.call, id)).toMatchObject({ data: { check: { status: 'held' } } })
})

it('one serious report keeps closed what the look finds even a little in', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  const slight = await writes(arjun.call, `At the beach ${mark('intimate', 0.1)}`, [circle])
  must(await report(meera.call, postOf(slight), 'intimate'))
  await world.settle()
  await world.tick()
  expect(await seePost(appa.call, slight)).toEqual(NOT_FOUND)
})

it.each(FALSELY)('one report as %s closes nobody’s name, and two do', async (category) => {
  const { arjun, meera, appa, circle } = await safeFamily()
  const nameFor = async (call: typeof appa.call) =>
    (await membersOf(call, circle)).find(({ id }) => id === arjun.id)?.name
  must(await report(meera.call, { kind: 'person', id: arjun.id }, category))
  expect(await nameFor(appa.call)).toBe('Arjun')
  must(await report(appa.call, { kind: 'person', id: arjun.id }))
  expect(await nameFor(appa.call)).toBe('?')
})

it('a circle with a reported letter can be closed, and the letter is there again once that is taken back', async () => {
  const { world, arjun, meera, circle } = await safeFamily()
  const text = `The house is sold ${mark('intimate', 0.1)}`
  const { id } = must(await writeTo(arjun.call, circle, meera, text))
  await world.settle()
  expect((await has(meera.call)).letters).toEqual([text])
  const mine = must(await report(meera.call, { kind: 'letter', id }, 'intimate'))
  must(await closeCircle(arjun.call, circle, circle.name, { password: PASSWORD }))
  must(await takeBackReport(meera.call, mine.id))
  expect((await has(meera.call)).letters).toEqual([text])
  expect(world.problems).toEqual([])
})
