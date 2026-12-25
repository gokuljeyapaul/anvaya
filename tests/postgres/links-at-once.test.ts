import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { SPOKEN } from '../support/made/sound'
import { WEBM } from '../support/made/voices'
import { appaIn, ask, FAMILY, must, QUESTION } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
const LINKS = 4
const HALF_AN_HOUR = 30 * 49
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

const asks = (call: Call, circle: Circle) =>
  ask(call, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true })

async function linksOf(server: Server, call: Call): Promise<Call[]> {
  const links: Call[] = []
  for (let i = 0; i < LINKS; i += 1) {
    const circle = must(await call('startCircle', FAMILY))
    links.push(server.browser(must(await asks(call, circle)).linkUrl))
  }
  return links
}

it('one link sending many recordings at the same moment gets no further than its share', async () => {
  const servers = [1, 2].map(() => outside.startServer({ mediaDailyFilesMax: 2 }))
  const [server] = servers
  if (!server) throw new Error('There are two servers')
  const { call } = await newPerson(server, 'Stranger')
  const links = await linksOf(server, call)
  const answers = await Promise.all(links.flatMap((link) => [1, 2, 3, 4].map(() => link('startAnswerUpload', WEBM))))
  const sent = answers.filter(({ ok }) => ok).length
  expect(sent).toBeGreaterThanOrEqual(LINKS)
  expect(sent).toBeLessThanOrEqual(2 + LINKS)
})

it('all links of one person answered at the same moment have one share of AI', async () => {
  const safety = { safetyPersonDailyPaise: 50_000, safetyDailyLimitPaise: 50_000 }
  const limits = { dailyLimitPaise: 100 * HALF_AN_HOUR, dailySharePaise: HALF_AN_HOUR, ...safety }
  const [one, two] = [outside.startServer(limits), outside.startServer(limits)]
  const { call } = await newPerson(one, 'Stranger')
  const links = await linksOf(one, call)
  const file = SPOKEN['audio/webm']({ minutes: 30 })
  await Promise.all(
    links.map(async (link) => {
      const promised = { contentType: 'audio/webm', bytes: file.length } as const
      const { audioId, uploadUrl } = must(await link('startAnswerUpload', promised))
      outside.files.receive(uploadUrl, file)
      must(await link('answer', { audioId, aiAllowed: true }))
    }),
  )
  await Promise.all([one.tick(), two.tick(), one.tick(), two.tick()])
  await outside.settle()
  expect(outside.ai.calls.filter((made) => made === 'transcribe')).toHaveLength(1)
})

it('whoever made the links closes their account while their answers come in, and nobody waits for ever', async () => {
  const server = outside.startServer()
  const { id: other } = await newPerson(server, 'Kavya')
  for (let round = 0; round < 6; round += 1) {
    const { call, id: maker } = await newPerson(server, `Stranger${String(round)}`)
    const links = await linksOf(server, call)
    // Somebody else runs the circles too, so they can leave.
    await database().pool.query(
      `insert into circle_member (circle_id, person_id, role)
       select circle_id, $1, 'core' from circle_member where person_id = $2`,
      [other, maker],
    )
    const sent = await Promise.all(
      links.map(async (link) => {
        const { audioId, uploadUrl } = must(await link('startAnswerUpload', WEBM))
        outside.files.receive(uploadUrl)
        return { link, audioId }
      }),
    )
    const answers = sent.map(({ link, audioId }) => link('answer', { audioId, aiAllowed: true }))
    const more = links.map((link) => link('startAnswerUpload', WEBM))
    const closing = closeAccount(call, { password: PASSWORD })
    const all = await Promise.all([...answers, ...more, server.tick()])
    for (const result of all) if (result && !result.ok) expect(result.error).not.toBe('internal')
    must(await closing)
    await outside.settle()
    await server.tick()
    await outside.settle()
  }
})
