import { afterEach, expect, it } from 'vitest'
import { PASSWORD } from '../support/circles'
import { arjunAsksAppa, must, storyIn, appaIn } from '../support/people'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'
import { joins } from '../support/invitations'
import { WEBM } from '../support/made/voices'

const database = realDatabase()
let outside: Outside

afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

/** Looking whether he has joined isn't enough: he may be joining at that very moment. */
it.each([true, false])(
  'a link’s "%s" to AI, saved while Appa is joining, is never his account’s',
  async (aiAllowed) => {
    const { pool, heldUp } = database()
    await pool.query('truncate person, circle cascade')
    outside = createOutside(database())
    const server = outside.startServer()
    const asked = await arjunAsksAppa(server)
    const personId = appaIn(asked.circle)
    const { circleId } = asked.thread
    const link = server.browser(asked.linkUrl)
    const { audioId, uploadUrl } = must(await link('startAnswerUpload', WEBM))
    outside.files.receive(uploadUrl)
    must(await asked.arjun('invite', { circleId, email: 'appa@example.com', who: { kind: 'already_here', personId } }))
    await server.settle()
    const token = /\/join#([\w-]+)/.exec(outside.email.sent.at(-1)?.text ?? '')?.[1] ?? ''

    // Both wait for Appa: first he joins, and then his answer is saved.
    const under: Promise<unknown>[] = []
    await transaction(pool, async (tx) => {
      await tx.query('select 1 from person where id = $1 for update', [personId])
      under.push(joins(server.browser(), token, { password: PASSWORD }).then(must))
      await heldUp(1)
      under.push(link('answer', { audioId, aiAllowed }).then(must))
      await heldUp(2)
    }).finally(() => Promise.allSettled(under))
    await Promise.all(under)
    await server.settle()

    await storyIn(asked)
    expect((await pool.query('select granted from consent where person_id = $1', [personId])).rows).toEqual([])
  },
)
