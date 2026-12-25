import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { finishMedia, seeMedia, startMedia } from '../support/media'
import { arjunAsksAppa, must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { WEBM } from '../support/made/voices'

const database = realDatabase()

/** Workers can run twice at once: the regular catch-up, and whatever a phone has just started. */
describe('two workers at the same moment', () => {
  let outside: Outside
  let one: Server
  let other: Server

  beforeEach(async () => {
    const { pool } = database()
    await pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade'
      from pg_tables where schemaname = 'public'); end $$`)
    outside = createOutside(database())
    one = outside.startServer()
    other = outside.startServer()
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  it('handle an event once', async () => {
    const arjun = await newPerson(one, 'Arjun')
    const file = jpeg()
    const picture = { kind: 'picture', contentType: 'image/jpeg', bytes: file.length }
    const { mediaId, uploadUrl } = must(await startMedia(arjun.call, picture))
    outside.files.receive(uploadUrl, file)

    // The first worker stops just before it writes the clean copy, so the event is still in its hands.
    let started = 0
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => (letGo = resolve))
    outside.files.beforeWriting = () => {
      started += 1
      return held
    }
    must(await finishMedia(arjun.call, mediaId))
    await vi.waitFor(() => {
      expect(started).toBe(1)
    })
    // The second may wait or give up, but not do the work as well.
    const second = other.tick()
    await Promise.race([second, new Promise((resolve) => setTimeout(resolve, 500))])
    letGo()
    await Promise.all([second, one.settle()])
    await Promise.all([one.tick(), other.tick()])
    await Promise.all([one.settle(), other.settle()])

    expect(started).toBe(1)
    expect(must(await seeMedia(arjun.call, mediaId)).status).toBe('ready')
    expect([...outside.files.stored]).toHaveLength(1)
  })

  it('pay for an AI step once', async () => {
    // No money yet, so the story waits.
    const poor = outside.startServer({ dailyLimitPaise: 0 })
    const { linkUrl } = await arjunAsksAppa(poor)
    const appa = poor.browser(linkUrl)
    const { audioId, uploadUrl } = must(await appa('startAnswerUpload', WEBM))
    outside.files.receive(uploadUrl)
    must(await appa('answer', { audioId, aiAllowed: true }))
    await poor.settle()
    expect(outside.ai.calls).toEqual([])

    // Taking a job lasts a moment, so the other worker always looks while the first is still taking it.
    await database().pool.query(`create or replace function linger() returns trigger language plpgsql as
        $$ begin perform pg_sleep(0.4); return new; end $$;
      create or replace trigger linger before update on job for each row when (new.status = 'running') execute function linger()`)
    await Promise.all([one.tick(), other.tick()])
    expect(outside.ai.calls.filter((name) => name === 'transcribe')).toHaveLength(1)
  })
})
