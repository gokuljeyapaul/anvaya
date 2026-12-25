import type { TurnId } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { appaAnswers, appaIn, appaJoins, ask, invitationToken, must, QUESTION, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { askFor, hears, lends, readingsIn, readingWorld, seeReading } from '../support/readings'
import type { ReadingWorld } from '../support/readings'
import { accepts } from '../support/invitations'
import { WEBM } from '../support/made/voices'

vi.setConfig({ testTimeout: 30_000 })
const REFUSED = { ok: false, error: 'invalid_request' }
const HIDDEN = { ok: false, error: 'not_found' }

let family: ReadingWorld
let asked: Asked
let storyId: TurnId
beforeEach(async () => {
  family = await readingWorld()
  const { world, arjun, circle } = family
  const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
  asked = { arjun, circle, ...must(await ask(arjun, question)) }
  await appaAnswers(world, asked.linkUrl, true)
  await world.settle()
  storyId = (await storyIn(asked)).id
  must(await arjun('confirmSpeaker', { turnId: storyId }))
})

describe('a copied voice', () => {
  let appa: Call
  let appaId: string
  beforeEach(async () => {
    const { world, circle, kamala } = family
    appa = await appaJoins(world, asked)
    appaId = appaIn(circle)
    await lends(world, appa, [circle])
    await lends(world, kamala.call, [circle])
    await world.settle()
    family.voices.spoken.length = 0
  })
  /** Written straight into the database, as no request of ours would. */
  async function putByHand(turnId: string, voiceOf: string): Promise<string> {
    const { rows } = await family.world.db.query<{ id: string }>(
      `insert into reading (circle_id, turn_id, language, voice_of, asked_by) values ($1, $2, 'ta-IN', $3, $3)
       returning id`,
      [family.circle.id, turnId, voiceOf],
    )
    const id = rows[0]?.id ?? ''
    await family.world.db.query('insert into reading_job (reading_id) values ($1)', [id])
    await family.world.tick()
    return id
  }
  async function repliesAloud(call: Call): Promise<string> {
    const { audioId, uploadUrl } = must(await call('startUpload', WEBM))
    family.world.upload(uploadUrl)
    const { id } = must(await call('reply', { threadId: asked.thread.id, said: { kind: 'audio', audioId } }))
    await family.world.settle()
    const { rows } = await family.world.db.query(`select 1 from derived where turn_id = $1 and kind = 'transcript'`, [
      id,
    ])
    expect(rows, 'the words of the reply').toHaveLength(1)
    return id
  }

  it('never reads a recorded reply, not even its owner’s own', async () => {
    const { voices, circle } = family
    const turnId = await repliesAloud(appa)
    const what = { kind: 'story', turnId }
    for (const voiceOf of [appaId, null]) {
      expect(await askFor(appa, circle, { what, language: 'ta-IN', voiceOf })).toEqual(REFUSED)
    }
    await putByHand(turnId, appaId)
    expect(voices.spoken).toEqual([])
  })

  it('never says somebody else’s words, whatever the database says', async () => {
    const { voices, kamala } = family
    const id = await putByHand(storyId, kamala.id)
    expect(must(await seeReading(kamala.call, id))).toMatchObject({ status: 'failed', url: null })
    expect(voices.spoken).toEqual([])
    // The same by hand for its own teller is read, so it was the words that stopped it.
    await putByHand(storyId, appaId)
    expect(voices.spoken).toHaveLength(1)
  })
})

describe('Appa’s story was read aloud to Kamala, and he joins with an account he had', () => {
  let readingId: string
  let appa: Someone
  const joins = async (granted: boolean | null) => {
    const { world, circle, arjun, kamala } = family
    const what = { kind: 'story', turnId: storyId }
    readingId = must(await askFor(kamala.call, circle, { what, language: 'ta-IN' })).id
    await world.settle()
    expect(await hears(world, kamala.call, readingId)).toMatch(/^standard\(/)
    appa = await newPerson(world, 'Appa')
    if (granted !== null) must(await appa.call('setConsent', { kind: 'ai_processing', granted }))
    const who = { kind: 'already_here', personId: appaIn(circle) } as const
    must(await arjun('invite', { circleId: circle.id, email: 'appa@example.com', who }))
    await world.settle()
    must(await accepts(appa.call, invitationToken(world)))
    await world.tick()
  }
  const filesOfIt = () => [...family.world.files.stored].filter((path) => path.includes(readingId))

  it('that says no to AI: the reading and its file are gone', async () => {
    await joins(false)
    const { arjun, circle, kamala, world } = family
    expect(await seeReading(kamala.call, readingId)).toEqual(HIDDEN)
    for (const call of [arjun, kamala.call, appa.call]) expect(await readingsIn(call, circle)).toEqual([])
    expect(filesOfIt()).toEqual([])
    // Only what AI made goes. What he said is still there.
    must(await kamala.call('play', { turnId: storyId }))
    expect(world.problems).toEqual([])
  })

  it.each([
    ['says yes to AI', true],
    ['was never asked about AI', null],
  ])('that %s: the reading stays', async (_what, granted) => {
    await joins(granted)
    expect(await hears(family.world, family.kamala.call, readingId)).toMatch(/^standard\(/)
    expect(filesOfIt()).toHaveLength(1)
    expect(family.world.problems).toEqual([])
  })
})
