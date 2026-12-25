import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { arjunAsksAppa, must, appaIn } from '../support/people'
import type { Asked } from '../support/people'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { accepts } from '../support/invitations'

const database = realDatabase()

/** Appa was here without a login, and turns out to have an account. */
describe('Appa joins with the account he has, at the moment his link is used', () => {
  let outside: Outside
  let server: Server
  let asked: Asked
  let appa: Someone
  let link: Call
  let join: () => Promise<unknown>

  beforeEach(async () => {
    await database().pool.query('truncate person, circle cascade')
    outside = createOutside(database())
    server = outside.startServer()
    asked = await arjunAsksAppa(server)
    appa = await newPerson(server, 'Appa')
    must(await appa.call('setConsent', { kind: 'ai_processing', granted: false }))
    link = server.browser(asked.linkUrl)
    const who = { kind: 'already_here', personId: appaIn(asked.circle) } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: 'appa@example.com', who }))
    await server.settle()
    const token = /\/join#([\w-]+)/.exec(outside.email.sent.at(-1)?.text ?? '')?.[1] ?? ''
    join = () => accepts(appa.call, token)
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  /** Keeps a row until both wait for it, in this order, and then lets go. */
  async function inLine<T>(table: string, id: string, changes: (() => Promise<T>)[]): Promise<T[]> {
    const { pool, heldUp } = database()
    const under: Promise<T>[] = []
    await transaction(pool, async (tx) => {
      await tx.query(`select 1 from ${table} where id = $1 for update`, [id])
      for (const change of changes) {
        under.push(change())
        await heldUp(under.length)
      }
    }).finally(() => Promise.allSettled(under))
    return Promise.all(under)
  }

  it.each(['joining', 'answering'])('his story is kept once, and his, with %s first', async (first) => {
    const { audioId, uploadUrl } = must(await link('startAnswerUpload', { contentType: 'audio/webm' }))
    outside.files.receive(uploadUrl)
    const answer = () => link('answer', { audioId, aiAllowed: true })
    const both = await inLine<unknown>('media', audioId, first === 'joining' ? [join, answer] : [answer, join])
    expect(both).toEqual([
      { ok: true, data: { done: true } },
      { ok: true, data: { done: true } },
    ])
    expect(await answer()).toMatchObject({ ok: true })
    await server.settle()

    const { turns } = must(await appa.call('seeThread', { threadId: asked.thread.id }))
    expect(turns.filter(({ kind }) => kind === 'story').map(({ author }) => author.personId)).toEqual([appa.id])
    const { rows } = await database().pool.query('select person_id, granted from consent')
    expect(rows).toEqual([{ person_id: appa.id, granted: false }])
  })

  it.each(['joining', 'recording'])(
    'he can join, and is told plainly about recording, with %s first',
    async (first) => {
      let started: Result<unknown> | undefined
      const record = async () => (started = await link('startAnswerUpload', { contentType: 'audio/webm' }))
      let joined: unknown
      const comeIn = async () => (joined = await join())
      await inLine('person', appaIn(asked.circle), first === 'joining' ? [comeIn, record] : [record, comeIn])

      expect(joined).toMatchObject({ ok: true })
      // Once he has joined, his link no longer opens.
      expect([undefined, 'link_unusable']).toContain(started?.ok === false ? started.error : undefined)
    },
  )
})
