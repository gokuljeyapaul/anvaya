import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { allowAi, createHelpers, readLetterIn, startDraft, times, WRITTEN } from '../support/letter-drafts'
import type { Helpers } from '../support/letter-drafts'
import { removeLetter, seeLetter, sendLetter, writeTo } from '../support/letters'
import type { Letter } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { finishMedia, seeMedia, startMedia } from '../support/media'
import { arjunStartsACircle, must } from '../support/people'
import { realDatabase } from './support/database'
import { inLine } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()

describe('letters, and what AI does for them, at the same moment', () => {
  let outside: Outside
  let server: Server
  let helpers: Helpers
  let arjun: Call
  let circle: Circle
  let meera: Someone

  beforeEach(async () => {
    const { pool } = database()
    await pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade'
      from pg_tables where schemaname = 'public'); end $$`)
    outside = createOutside(database())
    helpers = createHelpers()
    Object.assign(outside.ai, helpers.ai)
    server = outside.startServer()
    ;({ arjun, circle } = await arjunStartsACircle(server))
    meera = await newPerson(server, 'Meera')
    await pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      meera.id,
    ])
    await allowAi(arjun)
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  const rowsOf = async (table: string) => (await database().pool.query(`select 1 from ${table}`)).rowCount
  /** Jobs at Sarvam are looked at every few seconds. */
  async function later(): Promise<void> {
    await database().pool.query(`update letter_job set wait_until = now(), started_at = null where status <> 'running'`)
    await server.tick()
    await server.settle()
  }
  async function aPage(): Promise<string> {
    const file = jpeg()
    const promised = { kind: 'page', contentType: 'image/jpeg', bytes: file.length }
    const { mediaId, uploadUrl } = must(await startMedia(arjun, promised))
    outside.files.receive(uploadUrl, file)
    must(await finishMedia(arjun, mediaId))
    await server.settle()
    return mediaId
  }
  const sends = (draftId: string, text: string) =>
    sendLetter(arjun, circle, { to: { personId: meera.id }, text, draftId })

  it.each(['asking', 'deleting'] as const)(
    'a translation asked for while the letter is deleted, %s first: nothing of either is left',
    async (first) => {
      const { id } = must(await writeTo(arjun, circle, meera, 'The mangoes came'))
      // Arjun is the last who has it.
      must(await removeLetter(meera.call, id))
      const answers: Result<unknown>[] = []
      const asks = async () => answers.push(await readLetterIn(arjun, id, 'ta-IN'))
      const deletes = async () => must(await removeLetter(arjun, id))
      await inLine(database(), { table: 'letter', id: id }, ...(first === 'asking' ? [asks, deletes] : [deletes, asks]))
      expect(answers).toMatchObject([first === 'asking' ? { ok: true } : { ok: false, error: 'not_found' }])
      await server.settle()
      await later()
      for (const table of ['letter', 'letter_job', 'letter_made']) expect(await rowsOf(table), table).toBe(0)
      expect(times(helpers, 'translate_letter')).toBeLessThanOrEqual(1)
    },
  )

  it('one draft sent twice: one letter', async () => {
    const page = await aPage()
    const { id: draftId } = must(await startDraft(arjun, [page]))
    await server.settle()
    await later()
    const sent: Result<Letter>[] = []
    const send = async () => sent.push(await sends(draftId, WRITTEN))
    await inLine(database(), { table: 'letter_draft', id: draftId }, send, send)
    expect(sent.filter(({ ok }) => ok)).toHaveLength(1)
    expect(sent.find(({ ok }) => !ok)).toEqual({ ok: false, error: 'invalid_request' })
    expect(await rowsOf('letter')).toBe(1)
    expect(must(await seeMedia(meera.call, page)).url).not.toBeNull()
  })

  it.each(['the words', 'the letter'] as const)(
    'a draft sent just as its words arrive, %s first: the letter says what its writer sent',
    async (first) => {
      const page = await aPage()
      helpers.working = true
      const { id: draftId } = must(await startDraft(arjun, [page]))
      await server.settle()
      await later()
      helpers.working = false
      await database().pool.query('update letter_job set wait_until = now(), started_at = null')

      const sent: Result<Letter>[] = []
      const send = async () => sent.push(await sends(draftId, 'Typed by hand'))
      const arrives = async () => {
        await server.tick()
        await server.settle()
      }
      await inLine(
        database(),
        { table: 'letter_draft', id: draftId },
        ...(first === 'the words' ? [arrives, send] : [send, arrives]),
      )
      expect(sent).toHaveLength(1)
      const letter = must(sent[0] ?? { ok: false, error: 'offline' })
      expect(letter).toMatchObject({ text: 'Typed by hand', media: [{ id: page }] })
      await later()
      await vi.waitFor(async () => {
        expect(await rowsOf('letter_job')).toBe(0)
      })
      for (const table of ['letter_draft', 'letter_made']) expect(await rowsOf(table), table).toBe(0)
      expect(must(await seeLetter(meera.call, letter.id)).text).toBe('Typed by hand')
      expect(times(helpers, 'start_pages')).toBe(1)
    },
  )
})
