import { beforeEach, expect, it, vi } from 'vitest'
import { must } from '../support/people'
import {
  admin,
  casesOf,
  CHILD,
  dispute,
  DOUBTFUL,
  heldPost,
  lookAt,
  NOT_FOUND,
  onlyCase,
  picturePost,
  postOf,
  report,
  safeFamily,
  startAdmin,
  takeOrder,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { writes } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})

it('the address of a file does not say whose it is', async () => {
  const { world, arjun, circle } = family
  const { call } = await admin(world)
  const { postId } = await picturePost(family, DOUBTFUL)
  await world.settle()
  must(await dispute(arjun.call, postOf(postId)))
  const seen = must(await lookAt(call, (await onlyCase(call)).id))
  expect(seen.files).toHaveLength(1)
  for (const secret of [arjun.id, circle.id, postId]) expect(JSON.stringify(seen)).not.toContain(secret)
})

/** Nobody is told that something of theirs was reported. An admin is somebody too. */
it.each(['intimate', 'child_sexual'] as const)(
  'an admin does not learn that somebody reported something of their own: %s',
  async (about) => {
    const { world, arjun, meera } = family
    world.change({ admins: [arjun.id] })
    must(await startAdmin(arjun.call))
    const { postId } = await picturePost(family, 'the sea [[judge:hold]]')
    must(await report(meera.call, postOf(postId), about))
    await world.settle()
    expect(await casesOf(arjun.call)).toEqual([])
    expect(world.email.sent).toEqual([])
  },
)

it('an admin hears of a child case, however many disputes came before it that day', async () => {
  const { world, arjun } = family
  await admin(world)
  for (let one = 0; one < 5; one++)
    must(await dispute(arjun.call, postOf(await heldPost(family, `${String(one)} ${DOUBTFUL}`))))
  await world.settle()
  const before = world.email.sent.length
  await picturePost(family, CHILD)
  await world.settle()
  expect(world.email.sent).toHaveLength(before + 1)
})

it('an order opens nothing that was never shared with anybody', async () => {
  const { world, arjun } = family
  const { call } = await admin(world)
  const id = await writes(arjun.call, 'Only for me')
  expect(await takeOrder(call, postOf(id))).toEqual(NOT_FOUND)
})
