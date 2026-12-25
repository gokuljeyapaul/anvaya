import { describe, expect, it, vi } from 'vitest'
import { newPerson, startAlone } from '../support/circles'
import { allowAi, draftWorld, startDraft } from '../support/letter-drafts'
import { jpeg } from '../support/made/jpeg'
import { speaks } from '../support/letter-drafts'
import { uploads } from '../support/media'
import { must } from '../support/people'
import { askFor, readingWorld } from '../support/readings'
import { askerCalled, asksAloud } from '../support/sounds'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 60_000 })

const MANY = 8

/** Whose work was taken up, in that order, from what the queue itself wrote down. */
async function whose(world: Pick<World, 'db'>, sql: string): Promise<string[]> {
  return (await world.db.query<{ id: string }>(sql)).rows.map(({ id }) => id)
}
/** Somebody who asks for a lot is first in line only once. */
const expectTurns = (order: string[], one: string) => {
  expect(order).toHaveLength(MANY + 1)
  expect(order.indexOf(one), 'who comes before').toBeLessThanOrEqual(1)
}

/** Whoever comes first with a lot may not keep everybody else waiting. */
describe('work is taken in turns', () => {
  it('for what people say', async () => {
    const world = await createWorld()
    const [stranger, arjun] = [await askerCalled(world, 'Stranger'), await askerCalled(world, 'Arjun')]
    for (let i = 0; i < MANY; i += 1) await asksAloud(world, stranger)
    await asksAloud(world, arjun)
    await world.settle()
    await world.db.exec(`delete from derived; delete from job where kind <> 'transcribe';
      update job set status = 'waiting', attempts = 0, started_at = null, external_id = null, finished_at = null`)
    await world.tickAlone()
    const order = await whose(
      world,
      `select turn.author_id as id from job join turn on turn.id = turn_id
        where job.kind = 'transcribe' order by started_at`,
    )
    expectTurns(order, arjun.id)
  })

  it('for letters', async () => {
    const world = await draftWorld()
    world.helpers.working = true
    const [stranger, paati] = [await newPerson(world, 'Stranger'), await newPerson(world, 'Paati')]
    for (const { call } of [stranger, paati]) await allowAi(call)
    for (let i = 0; i < MANY; i += 1) must(await startDraft(stranger.call, [await speaks(world, stranger.call)]))
    must(await startDraft(paati.call, [await speaks(world, paati.call)]))
    await world.settle()
    await world.db.exec(`update letter_job set status = 'waiting', external_id = null, began_at = null, starts = 0,
      misses = 0, started_at = null, wait_until = created_at`)
    await world.tickAlone()
    const order = await whose(
      world,
      `select writer_id as id from letter_job join letter_draft draft on draft.id = draft_id order by started_at`,
    )
    expectTurns(order, paati.id)
  })

  it('for tales to be read', async () => {
    const { world, voices, kamala, circle } = await readingWorld()
    const stranger = await newPerson(world, 'Stranger')
    for (let i = 0; i < MANY; i += 1) {
      must(await askFor(stranger.call, must(await startAlone(stranger.call, `Number ${String(i)}`))))
    }
    must(await askFor(kamala.call, circle, { language: 'ta-IN' }))
    await world.settle()
    await world.db.exec(`update reading set made_at = null;
      insert into reading_job (reading_id, created_at) select id, created_at from reading
        on conflict (reading_id) do update set status = 'waiting', pieces = 0, misses = 0, started_at = null,
          finished_at = null, created_at = excluded.created_at`)
    voices.spoken.length = 0
    await world.tickAlone()
    expectTurns(
      voices.spoken.map(({ language }) => language),
      'ta-IN',
    )
  })

  it('for files that arrive', async () => {
    const world = await createWorld()
    const [stranger, arjun] = [await newPerson(world, 'Stranger'), await newPerson(world, 'Arjun')]
    const JPEG = { contentType: 'image/jpeg' }
    for (let i = 0; i < MANY; i += 1) await uploads(world, stranger.call, jpeg(), JPEG)
    await uploads(world, arjun.call, jpeg(), JPEG)
    // All of them at once, as after a minute in which nothing could be looked at.
    await world.db.exec(`update media set arrived_at = now();
      insert into event (kind, thing_id) select 'media_arrived', id from media order by created_at`)
    await world.tickAlone()
    const looked = [...new Set(world.files.looked.map((path) => path.split('/').slice(0, 2).join('/')))]
    expectTurns(
      looked.map((path) => path.split('/')[0] ?? ''),
      arjun.id,
    )
  })
})
