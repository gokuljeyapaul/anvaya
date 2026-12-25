import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { allowsAi, startHelper, tellHelper } from '../support/helper'
import { writeTo } from '../support/letters'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { inLine } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'
import { WEBM } from '../support/made/voices'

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

it.each([
  ['opening the helper', ({ call }: Someone) => startHelper(call)],
  [
    'saying something',
    ({ call }: Someone, conversationId: string, audioId: string) =>
      tellHelper(call, conversationId, { kind: 'said', audioId, pendingId: null }),
  ],
])('%s while the account closes is refused, and leaves nothing behind', async (_what, ask) => {
  const server = outside.startServer()
  const arjun = await newPerson(server, 'Arjun')
  const paati = await newPerson(server, 'Kamala')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`
  await database().pool.query(add, [circle.id, paati.id])
  // He keeps what he wrote to her, so a row without a name stays, and more could hang on it.
  must(await writeTo(arjun.call, circle, paati, 'The mangoes came.'))
  await allowsAi(paati.call)
  const { conversationId } = must(await startHelper(paati.call))
  const { audioId, uploadUrl } = must(await paati.call('startUpload', WEBM))
  outside.files.receive(uploadUrl)
  let asked: Result<unknown> | undefined
  // Closing has her row by the time it comes to her conversation, so the helper has to wait, and then finds her gone.
  await inLine(
    database(),
    { table: 'helper_conversation', id: conversationId },
    async () => must(await closeAccount(paati.call, { password: PASSWORD })),
    async () => (asked = await ask(paati, conversationId, audioId)),
  )
  expect(asked).toEqual({ ok: false, error: 'sign_in_required' })
  const { rows } = await database().pool.query(
    'select person_id from helper_conversation union all select person_id from helper_day',
  )
  expect(rows).toEqual([])
  expect(outside.helper.heard).toEqual([])
})
