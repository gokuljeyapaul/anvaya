import { expect, it, vi } from 'vitest'
import { calmFamily } from '../support/calm'
import { relativeIn, setRole } from '../support/circles'
import { beforeAppaJoins, joinsAsAppa } from '../support/confirming'
import { asks, says } from '../support/gatherings'
import { letterWorld } from '../support/letters'
import { opensLine, rings } from '../support/live-line'
import { appaAnswers, arjunAsksAppa, must } from '../support/people'
import { createWorld } from '../support/world'

/** SPEC 28.5: whoever asked waits for "Is this really Appa?", and a new role is news for whoever has it. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

it('an answer rings whoever asked before anybody has said whose voice it is, and nobody else', async () => {
  const { world, arjun, meera, appa, circle } = await calmFamily()
  const { thread } = must(await asks(arjun.call, circle, appa, 'Who sang?'))
  await world.settle()
  const [his, hers] = [rings(await opensLine(world, arjun.call)), rings(await opensLine(world, meera.call))]
  await says(appa.call, thread.id, 'I did.')
  await world.settle()
  expect([his() > 0, hers()]).toEqual([true, 0])
  const { turns } = must(await arjun.call('seeThread', { threadId: thread.id }))
  expect(turns.map(({ speakerConfirmed }) => speakerConfirmed)).toEqual([false, false])
})

it('so does an answer by private link, from somebody without an account', async () => {
  const world = await createWorld()
  const { arjun, circle, linkUrl } = await arjunAsksAppa(world)
  const meera = await relativeIn(world, circle, 'Meera')
  await world.settle()
  const [his, hers] = [rings(await opensLine(world, arjun)), rings(await opensLine(world, meera.call))]
  await appaAnswers(world, linkUrl)
  await world.settle()
  expect([his() > 0, hers()]).toEqual([true, 0])
})

it('so does one from an account that took the place kept for him, though nobody has said that it is him', async () => {
  const world = await letterWorld()
  const family = await beforeAppaJoins(world)
  const appa = await joinsAsAppa(world, family)
  await world.settle()
  const [his, hers] = [rings(await opensLine(world, family.arjun)), rings(await opensLine(world, family.meera.call))]
  await says(appa.call, family.arjunsThreadId, 'None at all.')
  await world.settle()
  expect([his() > 0, hers()]).toEqual([true, 0])
})

it('a new role rings whoever has it, and the same role again rings nobody', async () => {
  const { world, arjun, meera, circle } = await calmFamily()
  const suresh = await relativeIn(world, circle, 'Suresh')
  await world.settle()
  const [line, others] = [rings(await opensLine(world, suresh.call)), rings(await opensLine(world, meera.call))]
  const heard: number[] = []
  for (const role of ['core', 'core', 'member'] as const) {
    must(await setRole(arjun.call, circle, suresh.id, role))
    await world.settle()
    heard.push(line())
  }
  expect(heard).toEqual([1, 0, 1])
  expect(others()).toBe(0)
})
