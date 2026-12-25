import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, PASSWORD } from '../support/circles'
import { allowsAi, startHelper, tellHelper } from '../support/helper'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'
import { WEBM } from '../support/made/voices'

const database = realDatabase()
const SHARE = 3
const AT_ONCE = 8
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

it('saying many things at the same moment does not get past the share of the day', async () => {
  const servers = [1, 2].map(() => outside.startServer({ helperDailyMax: SHARE, dailyLimitPaise: 1_000_000 }))
  for (const name of ['Kamala', 'Lakshmi', 'Meera', 'Radha']) {
    const phones = servers.map((server) => server.browser())
    const [first, second] = phones
    if (!first || !second) throw new Error('There are two phones')
    await newPerson({ browser: () => first }, name)
    must(await second('signIn', { email: `${name.toLowerCase()}@example.com`, password: PASSWORD }))
    await allowsAi(first)
    const talks = await Promise.all(
      phones.map(async (call) => ({ call, id: must(await startHelper(call)).conversationId })),
    )
    const sounds = await Promise.all(
      Array.from({ length: AT_ONCE }, async (_, i) => {
        const talk = talks[i % talks.length]
        if (!talk) throw new Error('There are two talks')
        const { audioId, uploadUrl } = must(await talk.call('startUpload', WEBM))
        outside.files.receive(uploadUrl)
        return { ...talk, audioId }
      }),
    )
    const before = outside.helper.heard.length
    await Promise.all(
      sounds.map(({ call, id: talkId, audioId }) =>
        tellHelper(call, talkId, { kind: 'said', audioId, pendingId: null }),
      ),
    )
    expect(outside.helper.heard.length - before, name).toBe(SHARE)
  }
}, 30_000)
