import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { allFoundFine } from './support/found-fine'
import { whileClosing } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
/** Two that wait for each other are ended by Postgres, and that is reported here. */
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

/** Told by somebody who has left since, and written down. */
async function storyIn(circleId: string, askedBy: string): Promise<string> {
  const { rows } = await database().pool.query<{ id: string }>(
    `with teller as (insert into person (name, language) values ('Raman', 'ta-IN') returning id),
          place as (insert into circle_member (circle_id, person_id, role, removed_at) select $1, id, 'member', now() from teller),
          talk as (insert into thread (circle_id, asked_by, teller_id) select $1, $2, id from teller returning id, teller_id)
     insert into turn (thread_id, author_id, kind, audio_path, speaker_confirmed_by, speaker_confirmed_at)
     select id, teller_id, 'story', gen_random_uuid()::text, $2, now() from talk returning id`,
    [circleId, askedBy],
  )
  const id = rows[0]?.id ?? ''
  const words = [{ text: 'கடல்', startMs: 0, endMs: 90 }]
  await database().pool.query(`insert into derived (turn_id, kind, content) values ($1, 'transcript', $2)`, [
    id,
    JSON.stringify({ language: 'ta-IN', words }),
  ])
  await allFoundFine(database().pool)
  return id
}

it('keeping a word while the account closes is refused, and neither waits for the other', async () => {
  // Nobody else is in the circle, so it closes with the account.
  const { call, id } = await newPerson(outside.startServer(), 'Meera')
  const circle = must(await startAlone(call, 'Raman family'))
  const turnId = await storyIn(circle.id, id)
  let kept: Result<unknown> | undefined
  await whileClosing(
    database(),
    id,
    async () => must(await closeAccount(call, { password: PASSWORD })),
    async () => (kept = await call('keepWord', { turnId, word: 0 })),
  )
  expect(kept?.ok).toBe(false)
  // The story and the account have both gone. That is an answer, and nothing that went wrong.
  expect(['sign_in_required', 'not_found', 'invalid_request']).toContain(kept?.ok === false ? kept.error : '')
  const { rows } = await database().pool.query('select word_id from word_keeper union all select id from kept_word')
  expect(rows).toEqual([])
})
