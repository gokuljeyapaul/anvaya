import { expect, it } from 'vitest'
import { SPOKEN } from '../support/made/sound'
import { appaJoins, arjunAsksAppa, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const ENOUGH = { safetyPersonDailyPaise: 5000, safetyDailyLimitPaise: 5000 }

async function tellsFor(world: World, { linkUrl }: Asked, minutes: number, aiAllowed: boolean) {
  const file = SPOKEN['audio/webm']({ minutes })
  const appa = world.browser(linkUrl)
  const promised = { contentType: 'audio/webm', bytes: file.length } as const
  const { audioId, uploadUrl } = must(await appa('startAnswerUpload', promised))
  world.upload(uploadUrl, file)
  must(await appa('answer', { audioId, aiAllowed }))
  await world.settle()
}
const listens = ({ safety }: World) => safety.asked.filter(({ pass }) => pass === 'listen').length

it('a story of half an hour with a yes to AI is checked by its own transcript', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await tellsFor(world, asked, 30, true)
  must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
  expect(listens(world)).toBe(0)
})

it('a story too long to be checked is kept, its teller is told why, and it opens once more is allowed', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await tellsFor(world, asked, 20, false)
  await expect(storyIn(asked)).rejects.toThrow('no story')

  const appa = await appaJoins(world, asked)
  const story = await storyIn({ ...asked, arjun: appa })
  expect(story).toMatchObject({ check: { status: 'too_long', about: null } })
  must(await appa('play', { turnId: story.id }))

  world.change(ENOUGH)
  await world.tick()
  await expect(storyIn(asked)).rejects.toThrow('no story')
  await world.db.query(`update safety_check set next_try_at = next_try_at - interval '1 day'`)
  await world.tick()
  must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
  expect(listens(world)).toBe(1)
})

it('neither is a long answer by somebody with an account ever lost', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await tellsFor(world, asked, 1, false)
  const appa = await appaJoins(world, asked)
  const file = SPOKEN['audio/webm']({ minutes: 45 })
  const { audioId, uploadUrl } = must(await appa('startUpload', { contentType: 'audio/webm', bytes: file.length }))
  world.upload(uploadUrl, file)
  const said = { kind: 'audio', audioId } as const
  const turn = must(await appa('reply', { threadId: asked.thread.id, said }))
  expect(turn).toMatchObject({ check: { status: 'too_long' } })
  must(await appa('play', { turnId: turn.id }))
})
