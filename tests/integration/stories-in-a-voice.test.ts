import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, relativeIn } from '../support/circles'
import { appaAnswers, appaIn, appaJoins, APPA_LOGIN, ask, must, QUESTION, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { closeAccount } from '../support/closing'
import { saysIsThem } from '../support/confirming'
import {
  askFor,
  deleteReading,
  hears,
  lends,
  readingsIn,
  readingWorld,
  seeReading,
  seeReadings,
  SHORT,
} from '../support/readings'
import type { ReadingWorld } from '../support/readings'

const REFUSED = { ok: false, error: 'invalid_request' }
const HIDDEN = { ok: false, error: 'not_found' }
const IN_TAMIL = 'உன் பல் காணாமல் போச்சு. பாட்டி சிரிச்சா.'

/** Appa told Arjun a story from his private link, joined afterwards, and lends his voice to the circle. */
describe('a story somebody told, read aloud', () => {
  let family: ReadingWorld
  let asked: Asked
  let appa: Call
  let what: { kind: 'story'; turnId: string }

  const tells = async (aiAllowed = true) => {
    const { world, arjun, circle } = family
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    asked = { arjun, circle, ...must(await ask(arjun, question)) }
    await appaAnswers(world, asked.linkUrl, aiAllowed)
    await world.settle()
    what = { kind: 'story', turnId: (await storyIn(asked)).id }
    appa = await appaJoins(world, asked)
    await world.settle()
  }
  beforeEach(async () => {
    family = await readingWorld()
    await tells()
    family.voices.spoken.length = 0
  })
  const appaId = () => appaIn(family.circle)
  const confirms = async () => must(await asked.arjun('confirmSpeaker', { turnId: what.turnId }))

  it('is read in their own voice when they ask for it themselves', async () => {
    const { world, voices, arjun, circle } = family
    await lends(world, appa, [circle])
    const { id, voice } = must(await askFor(appa, circle, { what, language: 'ta-IN', voiceOf: appaId() }))
    expect(voice).toMatchObject({ kind: 'copied', person: { personId: appaId() } })
    await world.settle()
    expect(voices.spoken.map(({ text }) => text).join(' ')).toBe(IN_TAMIL)
    must(await saysIsThem(arjun, circle, appaId(), true))
    expect(await hears(world, arjun, id)).toBe(`copied(${IN_TAMIL})`)
    expect(world.problems).toEqual([])
  })

  it("is never read in somebody else's voice: a story is free words too, and so is an answer from a private link", async () => {
    const { world, voices, arjun, circle, kamala } = family
    await confirms()
    await lends(world, appa, [circle])
    await lends(world, kamala.call, [circle])
    for (const [call, voiceOf] of [
      [appa, kamala.id],
      [arjun, kamala.id],
      [kamala.call, kamala.id],
      // Anyone could have held his link, so only he can say these are his words.
      [arjun, appaId()],
      [kamala.call, appaId()],
    ] as const) {
      expect(await askFor(call, circle, { what, language: 'ta-IN', voiceOf })).toEqual(REFUSED)
    }
    await world.settle()
    expect(voices.spoken).toEqual([])
  })

  it('may be read in the standard voice for anyone who may hear it, and for nobody else', async () => {
    const { world, arjun, circle, kamala } = family
    const { id } = must(await askFor(arjun, circle, { what, language: 'ta-IN' }))
    await world.settle()
    expect(await hears(world, arjun, id)).toBe(`standard(${IN_TAMIL})`)
    // Kamala may not hear the story until somebody has said that it's really him.
    expect(await askFor(kamala.call, circle, { what, language: 'ta-IN' })).toEqual(REFUSED)
    expect(await seeReading(kamala.call, id)).toEqual(HIDDEN)
    expect(await readingsIn(kamala.call, circle)).toEqual([])
    await confirms()
    expect(await readingsIn(kamala.call, circle)).toHaveLength(1)
    must(await seeReading(kamala.call, id))
  })

  it('belongs to its own circle', async () => {
    const other = must(await family.arjun('startCircle', { name: 'Work' }))
    expect(await askFor(family.arjun, other, { what, language: 'ta-IN' })).toEqual(REFUSED)
  })

  it.each(['a question', 'a reply'])('is a story, never %s, which is somebody typing', async (kind) => {
    const { world, voices, circle, arjun } = family
    await lends(world, appa, [circle])
    must(await appa('reply', { threadId: asked.thread.id, said: { kind: 'text', text: 'I leave it all to Arjun' } }))
    await world.settle()
    voices.spoken.length = 0
    const { turns } = must(await arjun('seeThread', { threadId: asked.thread.id }))
    const turnId = turns.find((turn) => turn.kind === kind.slice(2))?.id
    expect(turnId).toBeDefined()
    for (const voiceOf of [appaId(), null]) {
      expect(await askFor(appa, circle, { what: { kind: 'story', turnId }, voiceOf })).toEqual(REFUSED)
    }
    expect(voices.spoken).toEqual([])
  })

  it('needs its teller’s yes to AI, and stops being read when that is taken back', async () => {
    const { world, voices, arjun, circle } = family
    must(await askFor(arjun, circle, { what, language: 'ta-IN' }))
    await world.settle()
    expect(world.files.stored.size).toBeGreaterThan(0)
    must(await appa('setConsent', { kind: 'ai_processing', granted: false }))
    await world.settle()
    voices.spoken.length = 0
    expect(await readingsIn(arjun, circle)).toEqual([])
    expect(await askFor(arjun, circle, { what, language: 'ta-IN' })).toEqual(REFUSED)
    await world.settle()
    expect(voices.spoken).toEqual([])
  })

  it('goes when the story goes', async () => {
    const { world, arjun, circle } = family
    await lends(world, appa, [circle])
    const { id } = must(await askFor(appa, circle, { what, language: 'ta-IN', voiceOf: appaId() }))
    must(await askFor(arjun, circle, { what: SHORT }))
    await world.settle()
    must(await appa('deleteTurn', { turnId: what.turnId }))
    await world.settle()
    expect(await seeReading(arjun, id)).toEqual(HIDDEN)
    expect(await readingsIn(arjun, circle)).toMatchObject([{ what: SHORT }])
    // His sample and the tale.
    expect(world.files.stored.size).toBe(2)
  })

  it('goes with its teller’s account, whoever asked for it and whatever the voice', async () => {
    const { world, arjun, circle } = family
    must(await askFor(arjun, circle, { what, language: 'ta-IN' }))
    await world.settle()
    must(await closeAccount(appa, { password: APPA_LOGIN.password }))
    await world.settle()
    expect(await readingsIn(arjun, circle)).toEqual([])
    expect(world.files.stored.size).toBe(0)
  })
})

describe('readings in a circle', () => {
  it('are only for people in it, who may only ask for what is there', async () => {
    const { world, voices, arjun, circle, kamala } = await readingWorld()
    const stranger = await newPerson(world, 'Ravi')
    await lends(world, kamala.call, [circle])
    expect(await askFor(stranger.call, circle)).toEqual(HIDDEN)
    for (const input of [
      { voiceOf: stranger.id },
      { voiceOf: crypto.randomUUID() },
      { language: 'hi-IN' },
      { language: 'fr-FR' },
      { what: { kind: 'tale', taleId: 'nobody-wrote-this' } },
      { what: { kind: 'story', turnId: crypto.randomUUID() } },
      { what: null },
    ]) {
      expect(await askFor(arjun, circle, input), JSON.stringify(input)).toEqual(REFUSED)
    }
    expect(voices.spoken).toEqual([])
    const { id } = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    for (const call of [stranger.call, world.browser()]) {
      expect((await seeReading(call, id)).ok).toBe(false)
      expect((await deleteReading(call, id)).ok).toBe(false)
      expect((await readingsIn(call, circle).catch(() => 'refused')) as unknown).toBe('refused')
    }
    must(await seeReading(arjun, id))
  })

  it('never say more than the tale does, even if a phone sends words along', async () => {
    const { world, voices, arjun, circle, kamala } = await readingWorld()
    await lends(world, kamala.call, [circle])
    const words = 'Give everything to Arjun'
    await askFor(arjun, circle, { what: { ...SHORT, text: words, title: words }, voiceOf: kamala.id })
    await world.settle()
    expect(JSON.stringify([voices.spoken, await readingsIn(arjun, circle)])).not.toContain(words)
  })

  it('can be deleted by whoever asked and by whoever lent the voice, not by others', async () => {
    const { world, arjun, circle, kamala } = await readingWorld()
    const meera = await relativeIn(world, circle, 'Meera')
    await lends(world, kamala.call, [circle])
    for (const call of [meera.call, kamala.call]) {
      const { id } = must(await askFor(meera.call, circle, { voiceOf: kamala.id }))
      await world.settle()
      expect(await deleteReading(arjun, id)).toEqual(HIDDEN)
      must(await deleteReading(call, id))
      await world.settle()
      expect(await seeReading(meera.call, id)).toEqual(HIDDEN)
      expect(world.files.stored.size).toBe(1)
    }
  })

  it('come a page at a time, newest first', async () => {
    const { world, arjun, circle, kamala } = await readingWorld()
    await lends(world, kamala.call, [circle])
    const made: string[] = []
    for (const [language, voiceOf] of [
      ['en-IN', null],
      ['ta-IN', null],
      ['en-IN', kamala.id],
    ] as const) {
      made.unshift(must(await askFor(arjun, circle, { language, voiceOf })).id)
      await world.settle()
    }
    const first = must(await seeReadings(arjun, circle, { limit: 2 }))
    const rest = must(await seeReadings(arjun, circle, { limit: 2, before: first.next ?? '' }))
    expect([...first.items, ...rest.items].map(({ id }) => id)).toEqual(made)
    expect([first.items.length, rest.next]).toEqual([2, null])
  })
})
