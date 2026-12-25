import { describe, expect, it, vi } from 'vitest'
import { anvayaSettingsIn } from '../../api/src/anvaya-settings'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD } from '../support/circles'
import { closeCircle } from '../support/closing'
import { daysPass } from '../support/housekeeping'
import { LINK_SECRET } from '../support/live'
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
    // Whatever the others sent, Appa never loses his story.
    must(await link('startAnswerUpload', WEBM))
    sent += 1
    for (let i = 0; i < 2; i += 1) if ((await link('startAnswerUpload', WEBM)).ok) sent += 1
  }
  expect(sent).toBeLessThanOrEqual(2 + CIRCLES - 1)
})

// Its room is for a story. One file after another that isn't sound would each be fetched and read, without an end.
it('room for a story is not room for any number of files that are refused', async () => {
  const world = await createWorld({ mediaDailyFilesMax: 2 })
  const [link] = await linksOfAStranger(world)
  if (!link) throw new Error('There is no link')
  let sent = 0
  for (let i = 0; i < 20; i += 1) {
    const started = await link('startAnswerUpload', WEBM)
    if (!started.ok) break
    sent += 1
    world.upload(started.data.uploadUrl, new Uint8Array(WEBM.bytes))
    const answer = await link('answer', { audioId: started.data.audioId, aiAllowed: false })
    expect(answer).toEqual({ ok: false, error: 'file_type_refused' })
  }
  expect(sent).toBeLessThan(20)
})

describe('how many private links one person makes', () => {
  const NO_MORE_TODAY = { ok: false, error: 'too_many_tries' }

  it('is ten a day, unless somebody sets it', () => {
    const given = { LINK_SECRET, WEB_ORIGIN: 'https://anvaya.test' }
    expect(anvayaSettingsIn(given)).toMatchObject({ linksDailyMax: 10 })
    expect(anvayaSettingsIn({ ...given, LINKS_DAILY_MAX: '3' })).toMatchObject({ linksDailyMax: 3 })
    expect(() => anvayaSettingsIn({ ...given, LINKS_DAILY_MAX: '0' })).toThrow('LINKS_DAILY_MAX')
  })

  it('has an end for the day, in all circles together, and nothing is left of what was refused', async () => {
    const world = await createWorld({ linksDailyMax: 2 })
    const { call } = await newPerson(world, 'Stranger')
    const { call: cousin } = await newPerson(world, 'Kavya')
    const asks = async (who: Call, withoutJoining = true) => {
      const circle = must(await who('startCircle', FAMILY))
      const answer = await ask(who, {
        circleId: circle.id,
        tellerId: appaIn(circle),
        question: QUESTION,
        withoutJoining,
      })
      return { circle, answer }
    }
    const { circle: first, answer } = await asks(call)
    must(answer)
    must((await asks(call)).answer)
    const threads = async () => (await world.db.query('select 1 from thread')).rows.length
    const before = await threads()
    expect((await asks(call)).answer).toEqual(NO_MORE_TODAY)
    expect(await threads()).toBe(before)
    // Closing a circle takes its links away, but not that they were made today.
    must(await closeCircle(call, first, first.name, { password: PASSWORD }))
    expect((await asks(call)).answer).toEqual(NO_MORE_TODAY)

    must((await asks(call, false)).answer)
    must((await asks(cousin)).answer)
    await daysPass(world, 1.01)
    must((await asks(call)).answer)
  })

  it('counts two that are asked for at the same moment', async () => {
    const world = await createWorld({ linksDailyMax: 1 })
    const { call } = await newPerson(world, 'Stranger')
    const circle = must(await call('startCircle', FAMILY))
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    const answers = await Promise.all([1, 2, 3].map(() => ask(call, question)))
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1)
  })
})
