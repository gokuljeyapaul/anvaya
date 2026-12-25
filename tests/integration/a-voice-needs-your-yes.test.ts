import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { PASSWORD } from '../support/circles'
import { allThatIsShownTo, beforeAppaJoins, joinsAsAppa, memberSeenBy, saysIsThem, WAYS } from '../support/confirming'
import type { Before, Joined } from '../support/confirming'
import { letterWorld, seeLetter } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { arjunInvitesPaati, must } from '../support/people'
import { askFor, deleteReading, hears, lends, listenTo } from '../support/readings'
import { readingsIn, seeReading, seeVoice, seeVoices, SHORT, SQUIRREL, TALES } from '../support/readings'
import { joins } from '../support/invitations'

vi.setConfig({ testTimeout: 30_000 })
const HIDDEN = { ok: false, error: 'not_found' }
const IN_HIS_VOICE = `copied(${SQUIRREL})`

let world: LetterWorld
let family: Before
let appa: Joined
beforeEach(async () => {
  world = await letterWorld(undefined, { tales: TALES })
  listenTo(world.ai)
  family = await beforeAppaJoins(world)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

const says = async (call: Call, isThem: boolean) => must(await saysIsThem(call, family.circle, appa.id, isThem))
const voicesFor = async (call: Call) => must(await seeVoices(call, family.circle)).items.map(({ personId }) => personId)

/** Whoever took Appa's place lends "his" voice, and has the short tale read in it. */
async function readsATale(): Promise<string> {
  await lends(world, appa.call, [family.circle])
  const { id } = must(await askFor(appa.call, family.circle, { voiceOf: appa.id }))
  await world.settle()
  expect(await hears(world, appa.call, id)).toBe(IN_HIS_VOICE)
  return id
}

async function expectClosed(call: Call, readingId: string): Promise<void> {
  expect.soft(await seeReading(call, readingId), 'opening the reading').toEqual(HIDDEN)
  expect.soft(await deleteReading(call, readingId), 'deleting it').toEqual(HIDDEN)
  expect.soft(await voicesFor(call), 'the voices to choose from').not.toContain(appa.id)
  expect.soft(await askFor(call, family.circle, { voiceOf: appa.id }), 'asking for one').not.toMatchObject({
    data: { voice: { kind: 'copied' } },
  })
  expect.soft(JSON.stringify(await readingsIn(call, family.circle)), 'the list').not.toContain('copied')
}
async function expectOpen(call: Call, readingId: string): Promise<void> {
  expect(await hears(world, call, readingId)).toBe(IN_HIS_VOICE)
  expect(await voicesFor(call)).toContain(appa.id)
  expect((await readingsIn(call, family.circle)).map(({ id }) => id)).toContain(readingId)
  expect(must(await askFor(call, family.circle, { voiceOf: appa.id })).id).toBe(readingId)
}

describe.each(Object.entries(WAYS))('Appa took his place %s, and lends his voice', (_, joins) => {
  it('it is closed to each of them, also to Arjun who invited him, until they say yes themselves', async () => {
    appa = await joins(world, family)
    const readingId = await readsATale()
    const { arjun, meera } = family
    await expectClosed(arjun, readingId)
    await expectClosed(meera.call, readingId)
    await says(meera.call, true)
    await expectOpen(meera.call, readingId)
    await expectClosed(arjun, readingId)
    await says(arjun, true)
    await expectOpen(arjun, readingId)
  })
})

describe('the voice of whoever took Appa’s place', () => {
  beforeEach(async () => {
    appa = await joinsAsAppa(world, family)
  })

  it.each(['Arjun, who invited him', 'Meera'])('closes at once when it is "Not them" for %s', async (who) => {
    const call = who === 'Meera' ? family.meera.call : family.arjun
    const readingId = await readsATale()
    await says(call, false)
    await expectClosed(call, readingId)
    await says(call, true)
    must(await askFor(call, family.circle, { language: 'ta-IN', voiceOf: appa.id }))
    await world.settle()
    await says(call, false)
    await expectClosed(call, readingId)
  })

  it.each(['Arjun, who invited him', 'Meera'])('gives %s no hint: all is as before he lent it', async (who) => {
    const call = who === 'Meera' ? family.meera.call : family.arjun
    const { circle } = family
    const asks = async () => {
      const { id, voice, status } = must(await askFor(call, circle, { voiceOf: appa.id }))
      return { id, voice, status }
    }
    await asks()
    await world.settle()
    const seen = async () => [
      await asks(),
      await voicesFor(call),
      (await readingsIn(call, circle)).map(({ id }) => id),
      await allThatIsShownTo(call, circle),
      world.email.sent.length,
    ]
    const before = await seen()
    await readsATale()
    expect(await seen()).toEqual(before)
  })

  it('reads his own story to himself, and to Arjun only after his yes', async () => {
    const { arjun, circle, arjunsThreadId } = family
    must(await appa.call('setConsent', { kind: 'ai_processing', granted: true }))
    const text = 'நான் மரத்தில் ஏறினேன்.'
    const story = must(await appa.call('reply', { threadId: arjunsThreadId, said: { kind: 'text', text } }))
    await lends(world, appa.call, [circle])
    const what = { kind: 'story', turnId: story.id }
    const { id } = must(await askFor(appa.call, circle, { what, language: 'ta-IN', voiceOf: appa.id }))
    await world.settle()
    expect(await hears(world, appa.call, id)).toBe(`copied(${text})`)
    expect(await seeReading(arjun, id)).toEqual(HIDDEN)
    // The story itself was never closed to him, nor is a voice that is nobody's.
    const { id: plain } = must(await askFor(arjun, circle, { what, language: 'ta-IN' }))
    await world.settle()
    expect(await hears(world, arjun, plain)).toBe(`standard(${text})`)
    await says(arjun, true)
    expect(await hears(world, arjun, id)).toBe(`copied(${text})`)
  })

  it('stays his to use, and he is never told who has or hasn’t said yes', async () => {
    await readsATale()
    const seen = async () =>
      JSON.stringify([
        await allThatIsShownTo(appa.call, family.circle),
        must(await seeVoice(appa.call)),
        await voicesFor(appa.call),
        (await readingsIn(appa.call, family.circle)).map(({ id, voice, askedBy }) => ({ id, voice, askedBy })),
        world.email.sent.length,
      ])
    // Only Arjun's can be compared: Meera's opens her letters too, which he does see.
    const before = await seen()
    await says(family.arjun, true)
    expect(await seen()).toBe(before)
    must(await askFor(appa.call, family.circle, { what: SHORT, voiceOf: appa.id }))
  })

  it('Arjun is told that he hasn’t said it himself yet, and what is private stays open meanwhile', async () => {
    const { arjun, meera, circle, arjunsLetterId } = family
    const seenBy = async (call: Call) => (await memberSeenBy(call, circle, appa.id))?.confirmed
    expect(await seenBy(arjun)).toBe('invited')
    expect(await seenBy(meera.call)).toBe('waiting')
    must(await seeLetter(appa.call, arjunsLetterId))
    await says(arjun, true)
    expect(await seenBy(arjun)).toBe('yes')
    await says(arjun, false)
    expect(await seenBy(arjun)).toBe('no')
    expect(await seenBy(meera.call)).toBe('waiting')
  })
})

it('somebody new lends their voice, and everybody hears it without being asked anything', async () => {
  const { arjun, meera, circle } = family
  const call = world.browser()
  const token = await arjunInvitesPaati(world, { arjun, circle })
  appa = { call, id: must(await joins(call, token, { password: PASSWORD })).id }
  const readingId = await readsATale()
  for (const one of [arjun, meera.call]) await expectOpen(one, readingId)
})
