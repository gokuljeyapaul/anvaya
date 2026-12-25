import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { jpeg } from '../support/made/jpeg'
import { deleteMedia, finishMedia, startMedia } from '../support/media'
import { changeMemory, createMemory, put, putsIn, seeMemory } from '../support/memories'
import type { Memory, Put } from '../support/memories'
import { arjunAsksAppa, must } from '../support/people'
import { deletePost, writes } from '../support/timelines'
import { realDatabase } from './support/database'
import { inLine } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()

describe('changing a memory while something in it is being deleted', () => {
  let outside: Outside
  let server: Server
  let arjun: Call
  let circle: Circle
  let threadId: string

  beforeEach(async () => {
    await database().pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ')
      || ' cascade' from pg_tables where schemaname = 'public'); end $$`)
    outside = createOutside(database())
    server = outside.startServer()
    const asked = await arjunAsksAppa(server)
    ;({ arjun, circle } = asked)
    threadId = asked.thread.id
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  async function picture(): Promise<Put> {
    const file = jpeg()
    const promised = { kind: 'picture', contentType: 'image/jpeg', bytes: file.length }
    const { mediaId, uploadUrl } = must(await startMedia(arjun, promised))
    outside.files.receive(uploadUrl, file)
    must(await finishMedia(arjun, mediaId))
    await server.settle()
    return put('media', mediaId)
  }
  const post = async () => put('post', await writes(arjun, 'The beach', [circle]))
  async function reply(): Promise<Put> {
    must(await arjun('reply', { threadId: threadId, said: { kind: 'text', text: 'I remember it too' } }))
    const { turns } = must(await arjun('seeThread', { threadId: threadId }))
    return put('turn', turns.at(-1)?.id ?? '')
  }
  const KINDS: Record<string, [make: () => Promise<Put>, remove: (id: string) => Promise<Result<unknown>>]> = {
    post: [post, (id) => deletePost(arjun, id)],
    turn: [reply, (id) => arjun('deleteTurn', { turnId: id })],
    media: [picture, (id) => deleteMedia(arjun, id)],
  }

  it.each(
    Object.keys(KINDS).flatMap((table) => (['changing', 'deleting'] as const).map((first) => [table, first] as const)),
  )('a %s, %s first: both end, and it is in no memory any more', async (table, first) => {
    const [make, remove] = KINDS[table] ?? [post, () => Promise.reject(new Error('Unknown'))]
    const [goes, stays] = [await make(), await post()]
    const memory = { title: 'Summer', things: [goes, stays], circleIds: [circle.id] }
    const { id } = must(await createMemory(arjun, memory))

    const changed: Result<Memory>[] = []
    const change = async () => changed.push(await changeMemory(arjun, id, { title: 'Winter', things: [stays, goes] }))
    const deleting = async () => must(await remove(goes.id))
    await inLine(
      database(),
      { table, id: goes.id },
      ...(first === 'changing' ? [change, deleting] : [deleting, change]),
    )
    await server.settle()

    const isChanged = first === 'changing'
    expect(changed).toMatchObject([isChanged ? { ok: true } : { ok: false, error: 'invalid_request' }])
    const seen = must(await seeMemory(arjun, id))
    expect(seen).toMatchObject({ title: isChanged ? 'Winter' : 'Summer', someForOthers: false })
    expect(putsIn(seen)).toEqual([stays])
    const { rows } = await database().pool.query('select 1 from memory_thing')
    expect(rows).toHaveLength(1)
    expect([...outside.files.stored]).toEqual([])
  })

  it('from two phones, each with a new picture: one of them has to look again, and no picture is lost', async () => {
    const pictures = [await picture(), await picture()]
    const memory = must(await createMemory(arjun, { title: 'Summer', things: [] }))
    const { id, changedAt } = memory
    const changed: Result<Memory>[] = []
    const adds = (one: Put) => async () =>
      changed.push(await changeMemory(arjun, id, { title: 'Summer', things: [one], changedAt }))
    await inLine(database(), { table: 'memory', id }, ...pictures.map(adds))
    await server.settle()

    const won = changed.findIndex(({ ok }) => ok)
    const refused = changed.filter(({ ok }) => !ok)
    expect(refused).toEqual([{ ok: false, error: 'look_again' }])
    const seen = must(await seeMemory(arjun, id))
    expect(changed[won]).toEqual({ ok: true, data: seen })
    expect(seen.things).toHaveLength(1)
    expect(outside.files.stored.size).toBe(2)
  })
})
