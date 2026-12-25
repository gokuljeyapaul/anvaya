import { afterEach, beforeEach, expect, it } from 'vitest'
import { createChild, openView, previewFor, putOnShelf } from '../support/children'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { allFoundFine } from './support/found-fine'
import { whileClosing } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
const ROUNDS = 12
const AT_ONCE = 6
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
const left = async (): Promise<string[]> => {
  const all = 'select child_id::text as id from child_shelf union all select id::text from child'
  const { rows } = await database().pool.query<{ id: string }>(all)
  return rows.map(({ id }) => id)
}
const many = <T>(work: () => Promise<T>) => Promise.all(Array.from({ length: AT_ONCE }, work))

it('opening a child’s view and closing the account never wait for each other', async () => {
  const server = outside.startServer()
  for (let round = 0; round < ROUNDS; round += 1) {
    const { call } = await newPerson(server, `Meera${String(round)}`)
    const child = must(await createChild(call, must(await startAlone(call, 'Raman family'))))
    const [closed] = await Promise.all([
      closeAccount(call, { password: PASSWORD }),
      many(() => openView(call, child.id)),
    ])
    // The view may have been first, and then this phone can close nothing.
    if (closed.ok) expect(await left()).toEqual([])
    else {
      await outside.settle()
      await database().pool.query('truncate person, circle cascade')
    }
  }
}, 60_000)

it('a child’s view opened while the account closes is refused, and neither waits for the other', async () => {
  const { call, id } = await newPerson(outside.startServer(), 'Meera')
  const child = must(await createChild(call, must(await startAlone(call, 'Raman family'))))
  let isOpen = true
  await whileClosing(
    database(),
    id,
    async () => must(await closeAccount(call, { password: PASSWORD })),
    async () => (isOpen = (await openView(call, child.id)).ok),
  )
  expect(isOpen).toBe(false)
  expect(await left()).toEqual([])
})

/** Somebody without an account told it, and it was confirmed and judged gentle. */
async function gentleStoryIn(circleId: string, askedBy: string): Promise<string> {
  const { rows } = await database().pool.query<{ id: string }>(
    `with teller as (insert into person (name, language) values ('Raman', 'ta-IN') returning id),
          place as (insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from teller),
          talk as (insert into thread (circle_id, asked_by, teller_id) select $1, $2, id from teller returning id, teller_id)
     insert into turn (thread_id, author_id, kind, audio_path, speaker_confirmed_by, speaker_confirmed_at)
     select id, teller_id, 'story', gen_random_uuid()::text, $2, now() from talk returning id`,
    [circleId, askedBy],
  )
  const id = rows[0]?.id ?? ''
  const judged = JSON.stringify({ kind: 'memory', mood: 'gentle' })
  await database().pool.query(`insert into derived (turn_id, kind, content) values ($1, 'judgement', $2)`, [id, judged])
  await allFoundFine(database().pool)
  return id
}

it('putting a story on the shelf and closing the circle never wait for each other', async () => {
  const { call, id } = await newPerson(outside.startServer(), 'Meera')
  for (let round = 0; round < ROUNDS; round += 1) {
    const circle = must(await startAlone(call, 'Raman family'))
    const child = must(await createChild(call, circle))
    const storyId = await gentleStoryIn(circle.id, id)
    const { mark } = must(await previewFor(call, child.id, storyId))
    const [, closed] = await Promise.all([
      many(() => putOnShelf(call, child.id, storyId, mark)),
      closeCircle(call, circle, circle.name, { password: PASSWORD }),
    ])
    must(closed)
    expect(await left()).toEqual([])
  }
}, 60_000)
