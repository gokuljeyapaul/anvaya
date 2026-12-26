import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { drops, watches } from '../support/calm'
import { newPerson, startAlone } from '../support/circles'
import { must } from '../support/people'
import { changePost, deletePost, seePost, sharePost, unsharePost, writes } from '../support/timelines'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()

describe('something that opens at the very moment it is taken back', () => {
  let outside: Outside
  beforeEach(async () => {
    await database().pool.query('truncate person, circle cascade')
    outside = createOutside(database())
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  type Ends = (
    call: Parameters<typeof deletePost>[0],
    postId: string,
    circle: Pick<Circle, 'id'>,
  ) => Promise<Result<unknown>>
  it.each<[string, Ends]>([
    ['stopped', (call, postId, circle) => unsharePost(call, postId, circle)],
    ['deleted', (call, postId) => deletePost(call, postId)],
    ['changed, and waits again', (call, postId) => changePost(call, postId, { text: 'Other words' })],
  ])('goes from the screen of whoever saw it when it is %s', async (_, ends) => {
    const server = outside.startServer({ shareWaitMinutes: 10 })
    const [arjun, meera] = [await newPerson(server, 'Arjun'), await newPerson(server, 'Meera')]
    const circle = must(await startAlone(arjun.call, 'Raman family'))
    const { pool, heldUp } = database()
    await pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      meera.id,
    ])
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    await outside.settle()
    const hears = await watches(meera.call)
    await pool.query(`update post_circle set shared_at = now() + interval '3 seconds' where post_id = $1`, [postId])

    let ending: Promise<Result<unknown>> = Promise.resolve({ ok: false, error: 'offline' })
    // It begins before the post opens, and has to wait for something else that holds the post.
    await transaction(pool, async (tx) => {
      await tx.query('select 1 from post where id = $1 for update', [postId])
      ending = ends(arjun.call, postId, circle)
      await heldUp(1)
      await expect.poll(async () => (await seePost(meera.call, postId)).ok, { timeout: 20_000 }).toBe(true)
    })
    must(await ending)
    expect((await seePost(meera.call, postId)).ok).toBe(false)
    expect(drops(await hears(), postId)).toBe(true)
  })
})
