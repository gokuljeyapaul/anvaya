import { expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { SPOKEN } from '../support/made/sound'
import { WEBM } from '../support/made/voices'
import { appaIn, ask, FAMILY, must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 60_000 })
const HALF_AN_HOUR = 30 * 49
const CIRCLES = 5

/**
 * Whoever opens a private link needs no account, and whoever made the link can open it too. So if each of them had a
 * whole share, one stranger could have as many as they like.
 */
async function linksOfAStranger(world: World): Promise<Call[]> {
  const { call } = await newPerson(world, 'Stranger')
  const links: Call[] = []
  for (let i = 0; i < CIRCLES; i += 1) {
    const circle = must(await call('startCircle', FAMILY))
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    links.push(world.browser(must(await ask(call, question)).linkUrl))
  }
  return links
}

it('all the private links of one person share one part of the day of AI', async () => {
  const world = await createWorld({ dailyLimitPaise: CIRCLES * HALF_AN_HOUR, dailySharePaise: HALF_AN_HOUR })
  const file = SPOKEN['audio/webm']({ minutes: 30 })
  for (const link of await linksOfAStranger(world)) {
    const { audioId, uploadUrl } = must(
      await link('startAnswerUpload', { contentType: 'audio/webm', bytes: file.length }),
    )
    world.upload(uploadUrl, file)
    must(await link('answer', { audioId, aiAllowed: true }))
  }
  await world.settle()
  await world.tick()
  // One of their own, and at most one for all who came by a link.
  expect(world.ai.calls.filter((call) => call === 'transcribe').length).toBeLessThanOrEqual(2)
})

it('and one part of the storage', async () => {
  const world = await createWorld({ mediaDailyFilesMax: 2 })
  let sent = 0
  for (const link of await linksOfAStranger(world)) {
    for (let i = 0; i < 2; i += 1) if ((await link('startAnswerUpload', WEBM)).ok) sent += 1
  }
  expect(sent).toBeGreaterThan(0)
  expect(sent).toBeLessThanOrEqual(4)
})
