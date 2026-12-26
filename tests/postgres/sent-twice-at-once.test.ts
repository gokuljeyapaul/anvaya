import type { Circle, Output } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { newPerson, PASSWORD, send, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { sendLetter } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { finishMedia, startMedia } from '../support/media'
import { createMemory, put } from '../support/memories'
import { appaIn, FAMILY, must, QUESTION } from '../support/people'
import { createPost } from '../support/timelines'
import { realDatabase } from './support/database'
import { whileClosing } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})
const countOf = async (table: string) => (await database().pool.query(`select 1 from ${table}`)).rowCount

async function family() {
  const server = outside.startServer()
  const { call, id } = await newPerson(server, 'Arjun')
  const circle = must(await call('startCircle', FAMILY))
  const showsPicture = async () => {
    const file = jpeg()
    const wanted = { kind: 'picture', contentType: 'image/jpeg', bytes: file.length }
    const { mediaId, uploadUrl } = must(await startMedia(call, wanted))
    outside.files.receive(uploadUrl, file)
    must(await finishMedia(call, mediaId))
    await server.settle()
    return mediaId
  }
  return { call, id, circle, showsPicture }
}
const asks = (call: Call, circle: { id: string }, tellerId: string, sendId: string) =>
  send<Output<'ask'>>(call, 'ask', { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: true, sendId })

it.each(['post', 'memory', 'letter', 'thread', 'circle'] as const)(
  'five tries at the same moment make one %s',
  async (what) => {
    const { call, circle, showsPicture } = await family()
    const before = (await countOf(what)) ?? 0
    for (let round = 0; round < 5; round += 1) {
      const sendId = crypto.randomUUID()
      const mediaId = await showsPicture()
      const makes = {
        post: () => createPost(call, { mediaIds: [mediaId], circleIds: [circle.id], sendId }),
        memory: () => createMemory(call, { title: 'Summer', things: [put('media', mediaId)], sendId }),
        letter: () => sendLetter(call, circle, { to: 'everyone', mediaIds: [mediaId], ...{ sendId } }),
        thread: () => asks(call, circle, appaIn(circle), sendId),
        circle: () => send<Circle>(call, 'startCircle', { ...FAMILY, sendId }),
      }
      const made = await Promise.all([1, 2, 3, 4, 5].map(() => makes[what]()))
      const found = made.map((one) => must(one as Result<{ id?: string; linkUrl?: string }>))
      expect(new Set(found.map(({ id, linkUrl }) => linkUrl ?? id)).size).toBe(1)
      expect(await countOf(what)).toBe(before + round + 1)
    }
    // Only the first of each five counts, and ten a day are fine.
    if (what === 'thread') expect(await countOf('link')).toBe(5)
  },
)

it('the last private link of the day, asked for twice at once, is there for both', async () => {
  const { call, circle } = await family()
  for (let i = 0; i < 9; i += 1) must(await asks(call, circle, appaIn(circle), crypto.randomUUID()))
  const sendId = crypto.randomUUID()
  await Promise.all([1, 2].map(() => asks(call, circle, appaIn(circle), sendId)))
  must(await asks(call, circle, appaIn(circle), sendId))
  expect(await countOf('link')).toBe(10)
})

it('an account that closes and something that is just sent never wait for each other', async () => {
  const { call, id } = await newPerson(outside.startServer(), 'Arjun')
  const circle = must(await startAlone(call, 'Raman family'))
  let closed: Result<unknown> | undefined
  let sent: Result<unknown> | undefined
  await whileClosing(
    database(),
    id,
    async () => (closed = await closeAccount(call, { password: PASSWORD })),
    async () => (sent = await createPost(call, { text: 'Bye', circleIds: [circle.id], sendId: crypto.randomUUID() })),
  )
  expect(closed?.ok).toBe(true)
  expect(sent?.ok).toBe(false)
  expect([await countOf('post'), await countOf('sent_once')]).toEqual([0, 0])
})
