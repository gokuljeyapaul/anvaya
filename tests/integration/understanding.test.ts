import { beforeEach, describe, expect, it } from 'vitest'
import { callback } from '../../api/src/integrations/fake'
import {
  appaAnswers,
  ARJUN,
  arjunAsksAppa,
  arjunStartsACircle,
  appaIn,
  appaTellsAStory,
  must,
  QUESTION,
  storyIn,
  ask,
} from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { M4A } from '../support/made/voices'

describe('understanding', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })

  it('writes the story down, translates it and picks words worth keeping', async () => {
    const asked = await appaTellsAStory(world)
    expect((await storyIn(asked)).understanding?.status).toBe('waiting')

    await world.settle()

    expect((await storyIn(asked)).understanding).toEqual({
      status: 'ready',
      transcript: world.ai.transcript,
      translation: [
        { fromWord: 0, toWord: 3, text: '[en-IN] உன் பல் காணாமல் போச்சு.' },
        { fromWord: 4, toWord: 5, text: '[en-IN] பாட்டி சிரிச்சா.' },
      ],
      // The suggestion about a word he never said is gone.
      wordsWorthKeeping: [{ word: 1, meaning: 'tooth', spelling: 'roman(பல்)' }],
      nextQuestion: 'What did Paati say?',
    })
    expect(world.problems).toEqual([])
  })

  it('translates the story as a whole, because each line explains the others', async () => {
    await appaTellsAStory(world)
    await world.settle()

    expect(world.ai.calls.filter((call) => call === 'translate')).toHaveLength(1)
  })

  it('sends nothing to AI unless Appa said yes', async () => {
    const asked = await arjunAsksAppa(world)
    await appaAnswers(world, asked.linkUrl, false)
    await world.settle()
    await world.tick()

    expect(world.ai.calls).toEqual([])
    expect((await storyIn(asked)).understanding).toBeNull()
  })

  it('stops if he changes his mind before the work is done', async () => {
    const asked = await arjunAsksAppa(world)
    world.ai.broken.add('transcribe')
    await appaAnswers(world, asked.linkUrl, true)
    await world.settle()
    const before = world.ai.calls.length
    await world.db.exec('update consent set granted = false')
    world.ai.broken.clear()
    await world.tick()

    expect(world.ai.calls).toHaveLength(before)
    expect((await storyIn(asked)).understanding).toBeNull()
  })

  it('recovers when a step fails once', async () => {
    world.ai.broken.add('translate')
    const asked = await appaTellsAStory(world)
    await world.settle()
    const halfway = (await storyIn(asked)).understanding
    expect(halfway).toMatchObject({ status: 'waiting', translation: [], nextQuestion: 'What did Paati say?' })

    world.ai.broken.clear()
    await world.tick()
    expect((await storyIn(asked)).understanding?.status).toBe('ready')
  })

  it('gives up after three tries', async () => {
    world.ai.broken.add('transcribe')
    await appaTellsAStory(world)
    await world.settle()
    for (let i = 0; i < 5; i += 1) await world.tick()

    expect(world.ai.calls).toEqual(['transcribe', 'transcribe', 'transcribe'])
  })

  it('tries again when the speech service never calls back', async () => {
    const asked = await arjunAsksAppa(world)
    await appaAnswers(world, asked.linkUrl, true)
    await world.settle()
    await world.db.exec(`delete from derived; delete from job where kind <> 'transcribe';
      update job set status = 'running', started_at = now() - interval '31 minutes'`)
    await world.tick()

    expect((await storyIn(asked)).understanding?.status).toBe('ready')
  })

  it('ignores a "finished" message that is forged, unknown or repeated', async () => {
    const asked = await appaTellsAStory(world)
    await world.settle()
    const calls = world.ai.calls.length
    const { rows } = await world.db.query<{ external_id: string }>(
      `select external_id from job where kind = 'transcribe'`,
    )
    const jobId = rows[0]?.external_id ?? ''

    expect(await world.receive(callback(jobId, 'wrong'))).toBe(401)
    expect(await world.receive(callback(crypto.randomUUID(), 'callback-secret'))).toBe(200)
    expect(await world.receive(callback(jobId, 'callback-secret'))).toBe(200)
    await world.settle()

    expect(world.ai.calls).toHaveLength(calls)
    expect((await storyIn(asked)).understanding?.status).toBe('ready')
  })

  it('does not get the day back by deleting a story', async () => {
    await appaTellsAStory(world)
    await world.settle()
    const spent = async () => (await world.db.query<{ paise: number }>('select paise from spending')).rows
    const before = await spent()
    expect(before[0]?.paise).toBeGreaterThan(0)

    await world.db.exec('delete from turn')
    expect(await spent()).toEqual(before)
  })

  it('lets nobody but Arjun hear a story he has not confirmed', async () => {
    const asked = await appaTellsAStory(world)
    const story = await storyIn(asked)
    const cousin = world.browser()
    const { id } = must(await cousin('signUp', { ...ARJUN, email: 'cousin@example.com' }))
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      asked.circle.id,
      id,
    ])
    const hidden = { ok: false, error: 'not_found' }

    expect(await cousin('seeThread', { threadId: asked.thread.id })).toEqual(hidden)
    expect(await cousin('play', { turnId: story.id })).toEqual(hidden)
  })
})

describe('reading the question aloud', () => {
  it('shows the original question until it can be read in his language', async () => {
    const world = await createWorld()
    world.ai.broken.add('read_aloud')
    const { arjun, circle } = await arjunStartsACircle(world)
    must(await arjun('setConsent', { kind: 'ai_processing', granted: true }))
    const { linkUrl } = must(
      await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }),
    )
    const appa = world.browser(linkUrl)
    await world.settle()
    expect(must(await appa('seeQuestion', {}))).toMatchObject({ question: QUESTION.text, readAloudUrl: null })

    world.ai.broken.clear()
    await world.tick()

    const seen = must(await appa('seeQuestion', {}))
    expect(seen.question).toBe(`[ta-IN] ${QUESTION.text}`)
    expect(seen.readAloudUrl).toContain('https://')
    expect(world.ai.calls).toEqual(['translate', 'read_aloud', 'translate', 'read_aloud'])
  })

  it('writes down a recorded question first, then reads it in his language', async () => {
    const world = await createWorld()
    world.ai.transcript = { language: 'en-IN', words: [{ text: 'Hello?', startMs: 0, endMs: 400 }] }
    const { arjun, circle } = await arjunStartsACircle(world)
    must(await arjun('setConsent', { kind: 'ai_processing', granted: true }))
    const { audioId, uploadUrl } = must(await arjun('startUpload', M4A))
    world.upload(uploadUrl)
    const question = { kind: 'audio', audioId } as const
    const { linkUrl } = must(
      await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: true }),
    )
    await world.settle()

    const seen = must(await world.browser(linkUrl)('seeQuestion', {}))
    expect(seen.question).toBe('[ta-IN] Hello?')
    expect(seen.originalUrl).toContain(audioId)
    expect(world.ai.calls).toEqual(['transcribe', 'translate', 'read_aloud'])
  })
})
