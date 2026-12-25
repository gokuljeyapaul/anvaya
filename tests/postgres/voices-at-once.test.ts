import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { finishMedia, startMedia } from '../support/media'
import { arjunStartsACircle, must } from '../support/people'
import {
  askFor,
  BRIDGE,
  lendVoice,
  listenTo,
  LONG,
  readingsIn,
  SAMPLE,
  takeVoiceBack,
  TALES,
} from '../support/readings'
import type { Voices } from '../support/readings'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
let outside: Outside
let one: Server
let other: Server
let voices: Voices
let family: Awaited<ReturnType<typeof arjunStartsACircle>>
let kamala: Someone

beforeEach(async () => {
  const { pool } = database()
  await pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade'
    from pg_tables where schemaname = 'public'); end $$`)
  outside = createOutside(database())
  voices = listenTo(outside.ai)
  one = outside.startServer({ tales: TALES })
  other = outside.startServer({ tales: TALES })
  family = await arjunStartsACircle(one)
  kamala = await newPerson(other, 'Kamala')
  await pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    family.circle.id,
    kamala.id,
  ])
  await lends()
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})
async function lends(): Promise<void> {
  const promised = { kind: 'voice_sample', contentType: 'audio/wav', bytes: SAMPLE.length }
  const { mediaId, uploadUrl } = must(await startMedia(kamala.call, promised))
  outside.files.receive(uploadUrl, SAMPLE)
  must(await finishMedia(kamala.call, mediaId))
  await other.settle()
  must(await lendVoice(kamala.call, mediaId, [family.circle]))
}
const finish = async () => {
  for (let round = 0; round < 3; round += 1) {
    await Promise.all([one.settle(), other.settle()])
    await Promise.all([one.tick(), other.tick()])
  }
}

it('two people who ask at the same moment get one reading, paid for once', async () => {
  const { arjun, circle } = family
  const wish = { voiceOf: kamala.id }
  const asked = await Promise.all([askFor(arjun, circle, wish), askFor(kamala.call, circle, wish)])
  await finish()
  expect(new Set(asked.map((each) => must(each).id)).size).toBe(1)
  expect(voices.spoken).toHaveLength(1)
})

it('a no that comes while two workers are busy leaves nothing, wherever they were', async () => {
  const { arjun, circle } = family
  for (const pieces of [1, 2, 'the file'] as const) {
    let letGo = (): void => undefined
    let waiting = false
    const held = () => {
      waiting = true
      return new Promise<void>((resolve) => (letGo = resolve))
    }
    voices.spoken.length = 0
    voices.whileReading = () => (voices.spoken.length === pieces ? held() : undefined)
    if (pieces === 'the file') {
      // Only the reading itself, not what is kept of it on the way.
      const all = Math.ceil(BRIDGE.length / 1000)
      outside.files.beforeWriting = () => (voices.spoken.length >= all && !waiting ? held() : Promise.resolve())
    }
    must(await askFor(arjun, circle, { what: LONG, voiceOf: kamala.id }))
    await vi.waitFor(() => {
      expect(waiting).toBe(true)
    })
    const no = takeVoiceBack(kamala.call)
    await Promise.race([no, new Promise((resolve) => setTimeout(resolve, 300))])
    // The other worker clears what there is by now.
    await Promise.race([other.tick(), new Promise((resolve) => setTimeout(resolve, 300))])
    const spoken = voices.spoken.length
    letGo()
    must(await no)
    await finish()
    expect(voices.spoken).toHaveLength(spoken)
    expect([...outside.files.stored]).toEqual([])
    expect(await readingsIn(arjun, circle)).toEqual([])
    await lends()
  }
})
