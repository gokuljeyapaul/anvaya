import { expect, it } from 'vitest'
import { PASSWORD } from '../support/circles'
import { closeCircle } from '../support/closing'
import { daysPass } from '../support/housekeeping'
import { has, writeTo } from '../support/letters'
import { must } from '../support/people'
import { mark, NOT_FOUND, picturePost, postOf, report, safeFamily, takeBackReport } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, deletePost, seePost, seesIn, writes } from '../support/timelines'

const FALSELY = ['intimate', 'child_sexual'] as const

it('one false report as intimate doesn’t keep words from the others, nor move them', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  const id = await writes(arjun.call, 'The house is sold', [circle])
  await writes(arjun.call, 'We moved', [circle])
  must(await report(meera.call, postOf(id), 'intimate'))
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

it.each(FALSELY)('one report as %s closes nobody’s name nor that of a circle, and two do', async (category) => {
  const { arjun, meera, appa, circle } = await safeFamily()
  const names = async () => {
    const { name, members } = must(await appa.call('seeCircle', { circleId: circle.id }))
    return [name, members.find(({ id }) => id === arjun.id)?.name]
  }
  const both = [
    { kind: 'circle', id: circle.id },
    { kind: 'person', id: arjun.id },
  ] as const
  for (const what of both) must(await report(meera.call, what, category))
  expect(await names()).toEqual(['Raman family', 'Arjun'])
  for (const what of both) must(await report(appa.call, what))
  expect(await names()).toEqual(['?', '?'])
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

it('an intimate picture stays closed after one report, until that is taken back', async () => {
  const family = await safeFamily()
  const { world, meera, appa } = family
  const { postId } = await picturePost(family, 'the garden')
  const mine = must(await report(meera.call, postOf(postId), 'intimate'))
  for (let day = 0; day < 2; day++) {
    await world.settle()
    await daysPass(world, 1)
    await world.tick()
    expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
  }
  must(await takeBackReport(meera.call, mine.id))
  must(await seePost(appa.call, postId))
})

it.each<[string, (family: SafeFamily, postId: string, reportId: string) => Promise<unknown>]>([
  ['whoever reported it', ({ meera }, _, reportId) => takeBackReport(meera.call, reportId)],
  ['its author, with other words', ({ arjun }, postId) => changePost(arjun.call, postId, { text: 'Something else' })],
  ['time', ({ world }) => daysPass(world, 2)],
])('what was reported as sexual with a child is not opened again by %s', async (_, act) => {
  const family = await safeFamily()
  const { world, arjun, meera, appa, circle } = family
  const id = await writes(arjun.call, 'At the beach', [circle])
  const mine = must(await report(meera.call, postOf(id), 'child_sexual'))
  await act(family, id, mine.id)
  await world.settle()
  await world.tick()
  expect(await seePost(appa.call, id)).toEqual(NOT_FOUND)
  // Says nothing of what it was taken for.
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
})

it('nor is its picture deleted by its author', async () => {
  const family = await safeFamily()
  const { world, arjun, meera } = family
  const { postId, mediaId } = await picturePost(family, 'the garden')
  const { rows } = await world.db.query<{ path: string }>('select path from media where id = $1', [mediaId])
  must(await report(meera.call, postOf(postId), 'child_sexual'))
  must(await deletePost(arjun.call, postId))
  await daysPass(world, 400)
  await world.cleanUp()
  expect([...world.files.stored]).toContain(rows[0]?.path)
})
