import { beforeEach, expect, it, vi } from 'vitest'
import { calmFamily, NOTHING, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { leaveCircle, PASSWORD, startAlone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { asks } from '../support/conversations'
import { sendLetter } from '../support/letters'
import { must } from '../support/people'
import { BAD, DOUBTFUL } from '../support/safety'
import { changePost, seePost, sharePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

/** The same mistakes as in calm-attacks-2, looked for in other places. */
let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})

it('somebody who got a letter that was held hears nothing when its sender closes their account', async () => {
  const { world, meera, appa, circle } = family
  must(await sendLetter(meera.call, circle, { to: { personId: appa.id }, text: `Our ${BAD}` }))
  await world.settle()
  must(await leaveCircle(appa.call, circle))
  const hears = await watches(appa.call)
  must(await closeAccount(meera.call, { password: PASSWORD }))
  expect(await hears()).toMatchObject(NOTHING)
})

it('a circle hears nothing when AI is no longer allowed for what still waits', async () => {
  const { world, arjun, meera, appa, circle, childId } = family
  must(await meera.call('setConsent', { kind: 'ai_processing', granted: true }))
  await asks(meera, circle, appa, 'Why is the sea salty?', childId)
  await world.settle()
  await world.tick()
  expect((await world.db.query('select 1 from derived')).rows).not.toEqual([])
  const [his, appas] = [await watches(arjun.call), await watches(appa.call)]
  must(await meera.call('setConsent', { kind: 'ai_processing', granted: false }))
  for (const hears of [his, appas]) expect(await hears()).toMatchObject(NOTHING)
})

it('what waited in a circle that closed was never open, so its author still hears why it is held', async () => {
  const { world, arjun, circle } = family
  const own = must(await startAlone(arjun.call, 'Only for now'))
  const postId = await writes(arjun.call, 'My diary')
  must(await sharePost(arjun.call, postId, own))
  await world.settle()
  must(await closeCircle(arjun.call, own, 'Only for now', { password: PASSWORD }))
  await waitIsOver(world)
  must(await changePost(arjun.call, postId, { text: `My ${DOUBTFUL}` }))
  must(await sharePost(arjun.call, postId, circle))
  await world.settle()
  expect(must(await seePost(arjun.call, postId))).toMatchObject({ check: { status: 'held', about: 'threats' } })
})
