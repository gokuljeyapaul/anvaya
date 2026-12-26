import { expect, it, vi } from 'vitest'
import { newPerson, send } from '../support/circles'
import { linkToPlace } from '../support/confirming'
import { accepts } from '../support/invitations'
import { appaTellsAStory, must, storyIn } from '../support/people'
import {
  admin,
  NOT_FOUND,
  onlyCase,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeCases,
  shutDown,
  takeOrder,
  twoAdmins,
} from '../support/safety'
import { changePost, seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

it('one admin cannot shut the other one out', async () => {
  const { world, circle } = await safeFamily()
  const { first, second } = await twoAdmins(world)
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circle.id,
    second.id,
  ])
  const { id } = must(await takeOrder(first.call, postOf(await writes(second.call, 'Mine', [circle]))))
  await shutDown(first.call, id, 'account', 'now')
  must(await seeCases(second.call))
})

it('a picture that was closed by order stays closed when its author changes a word beside it', async () => {
  const family = await safeFamily()
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const { postId } = await picturePost(family, 'the sea')
  await world.settle()
  must(await seePost(meera.call, postId))
  must(await takeOrder(call, postOf(postId)))
  must(await changePost(arjun.call, postId, { text: 'Look at this.' }))
  await world.settle()
  expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
})

it('closed for good, somebody without an account does not go on in one that they had already', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  await world.settle()
  const { id: turnId } = await storyIn(asked)
  const { first, second } = await twoAdmins(world)
  must(await report(asked.arjun, { kind: 'turn', id: turnId }, 'child_sexual'))
  const { id } = await onlyCase(first.call)
  for (const { call } of [first, second]) must(await shutDown(call, id, 'account', 'good'))

  const token = await linkToPlace(asked.arjun, asked.circle, asked.thread.teller.personId)
  const appa = await newPerson(world, 'Raman')
  await accepts(appa.call, token)
  const { items } = await send<{ items: { id: string }[] }>(appa.call, 'seeCircles', {}).then((seen) =>
    seen.ok ? seen.data : { items: [] },
  )
  expect(items.map((circle) => circle.id)).not.toContain(asked.circle.id)
})
