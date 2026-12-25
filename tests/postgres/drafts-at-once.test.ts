import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { newPerson, startAlone } from '../support/circles'
import { allowAi, startDraft, WRITTEN } from '../support/letter-drafts'
import { sendLetter } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { finishMedia, seeMedia, startMedia } from '../support/media'
import { must } from '../support/people'
import { createPost, seePosts } from '../support/timelines'
import { realDatabase } from './support/database'
import { inLine } from './support/in-line'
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

it.each(['a post', 'a letter'])(
  'one draft used at once for a post and for %s: only the first is made',
  async (other) => {
    const server = outside.startServer()
    const { call } = await newPerson(server, 'Meera')
    const circle = must(await startAlone(call, 'Raman family'))
    const arjun = await newPerson(server, 'Arjun')
    const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`
    await database().pool.query(add, [circle.id, arjun.id])
    await allowAi(call)
    const file = jpeg()
    const { mediaId, uploadUrl } = must(
      await startMedia(call, { kind: 'page', contentType: 'image/jpeg', bytes: file.length }),
    )
    outside.files.receive(uploadUrl, file)
    must(await finishMedia(call, mediaId))
    await server.settle()
    const { id: draftId } = must(await startDraft(call, [mediaId]))
    await server.settle()

    const made: Result<unknown>[] = []
    const posts = async () => made.push(await createPost(call, { text: WRITTEN, draftId }))
    const sends = async () => made.push(await sendLetter(call, circle, { to: 'everyone', text: WRITTEN, draftId }))
    await inLine(database(), { table: 'letter_draft', id: draftId }, posts, other === 'a post' ? posts : sends)
    expect(made.filter(({ ok }) => ok)).toHaveLength(1)
    expect(made.find(({ ok }) => !ok)).toEqual({ ok: false, error: 'invalid_request' })
    expect([await countOf('post'), await countOf('letter')]).toEqual([1, 0])
    expect(must(await seePosts(call)).items).toMatchObject([{ media: [{ id: mediaId }] }])
    expect(must(await seeMedia(call, mediaId)).url).not.toBeNull()
  },
)
