import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { relativeIn, send } from '../support/circles'
import { allowAi } from '../support/letter-drafts'
import { cardFor, IN_TAMIL, records, replies, talkers, turnFor } from '../support/own-language'
import type { ReadAloud, SeenTurn, Talkers } from '../support/own-language'
import { must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const LAUGHED = { kind: 'text', text: 'And then she laughed.' } as const
const HELLO = { language: 'en-IN' as const, words: [{ text: 'Hello?', startMs: 0, endMs: 400 }] }

let world: World
let family: Talkers
beforeEach(async () => {
  world = await createWorld()
  family = await talkers(world)
})

/** The words, and a sound that really plays. */
async function expectReadAloud(made: ReadAloud | null | undefined, text: string): Promise<void> {
  expect(made).toEqual({ text, url: expect.any(String) as string, expiresAt: expect.any(String) as string })
  expect((await world.files.open(made?.url ?? ''))?.bytes.length).toBeGreaterThan(0)
  expect(Date.parse(made?.expiresAt ?? '')).toBeGreaterThan(Date.now())
}

describe('somebody with an account', () => {
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('reads and hears a typed question in their own language, each time they look, beside the original', async () => {
    const { appa, asks } = family
    const { id } = await asks()
    await world.settle()
    for (let look = 0; look < 2; look += 1) {
      const question = await turnFor(appa, id)
      expect(question).toMatchObject({ text: QUESTION.text, hasAudio: false, understanding: { status: 'ready' } })
      await expectReadAloud(question.readAloud, IN_TAMIL)
    }
  })

  it('and a recorded one, whose own recording still plays', async () => {
    world.ai.transcript = HELLO
    const { arjun, appa, asks } = family
    const { id } = await asks(await records(world, arjun))
    await world.settle()
    const question = await turnFor(appa, id)
    expect(question).toMatchObject({ text: null, hasAudio: true })
    await expectReadAloud(question.readAloud, '[ta-IN] Hello?')
    const { url } = must(await appa('play', { turnId: question.id }))
    expect(url).not.toBe(question.readAloud?.url)
  })

  it('finds a question in their language in the list as well, also when it was only spoken', async () => {
    world.ai.transcript = HELLO
    const { arjun, appa, circle, asks } = family
    const [typed, spoken] = [await asks(), await asks(await records(world, arjun))]
    await world.settle()
    const card = await cardFor(appa, circle, typed.id)
    expect(card?.question).toBe(QUESTION.text)
    await expectReadAloud(card?.readAloud, IN_TAMIL)
    await expectReadAloud((await cardFor(appa, circle, spoken.id))?.readAloud, '[ta-IN] Hello?')
  })

  it('and so does whoever asked, with a typed story and a typed reply', async () => {
    const { arjun, appa, asks } = family
    await allowAi(appa)
    const { id } = await asks()
    const story = await replies(appa, id, { kind: 'text', text: 'There were many.' })
    await replies(appa, id, LAUGHED)
    await world.settle()
    await expectReadAloud((await turnFor(arjun, id, 'story')).readAloud, '[en-IN] There were many.')
    await expectReadAloud((await turnFor(arjun, id, 'reply')).readAloud, `[en-IN] ${LAUGHED.text}`)
    // Saying who told it answers with the turn too.
    const confirmed = must(await send<SeenTurn>(arjun, 'confirmSpeaker', { turnId: story.id }))
    await expectReadAloud(confirmed.readAloud, '[en-IN] There were many.')
  })

  it('has a spoken story translated as before, and nothing read aloud', async () => {
    const { arjun, appa, asks } = family
    await allowAi(appa)
    const { id } = await asks()
    await replies(appa, id, await records(world, appa))
    await world.settle()
    const story = await turnFor(arjun, id, 'story')
    expect(story).toMatchObject({ readAloud: null, understanding: { status: 'ready' } })
    expect(story.understanding?.translation.length).toBeGreaterThan(0)
  })

  it('who speaks the same language hears the same words', async () => {
    const suresh = await relativeIn(world, family.circle, 'Suresh')
    const { language } = must(await suresh.call('seeProfile', {}))
    expect(language).toBe('en-IN')
    const { id } = await family.asks(QUESTION, suresh.id)
    await world.settle()
    await expectReadAloud((await turnFor(suresh.call, id)).readAloud, QUESTION.text)
  })

  it('looks as often as they like, and it is paid for once', async () => {
    const { appa, circle, asks } = family
    const { id } = await asks()
    await world.settle()
    const calls = [...world.ai.calls]
    expect(calls).toEqual(['translate', 'read_aloud'])
    for (let look = 0; look < 3; look += 1) {
      expect((await turnFor(appa, id)).readAloud).toBeTruthy()
      expect((await cardFor(appa, circle, id))?.readAloud).toBeTruthy()
      await world.settle()
      await world.tick()
    }
    expect(world.ai.calls).toEqual(calls)
  })
})

describe('until there is anything to hear', () => {
  it('it waits, and then says that it failed, and the original is there all along', async () => {
    const { appa, circle, asks } = family
    world.ai.broken.add('read_aloud')
    const { id } = await asks()
    const seen = async () => ({ ...(await turnFor(appa, id)), card: (await cardFor(appa, circle, id))?.readAloud })
    const nothing = { text: QUESTION.text, readAloud: null, card: null }
    expect(await seen()).toMatchObject({ ...nothing, understanding: { status: 'waiting' } })
    await world.settle()
    for (let tries = 0; tries < 4; tries += 1) await world.tick()
    expect(await seen()).toMatchObject({ ...nothing, understanding: { status: 'failed' } })
  })

  it("it says when the day's money is used up", async () => {
    world = await createWorld({ dailyLimitPaise: 0 })
    const { appa, asks } = await talkers(world)
    const { id } = await asks()
    await world.settle()
    expect(await turnFor(appa, id)).toMatchObject({ readAloud: null, understanding: { status: 'daily_limit' } })
  })

  it("nothing is there at all when its writer hasn't allowed AI", async () => {
    const { arjun, appa, asks } = family
    const { id } = await asks()
    await replies(appa, id, LAUGHED)
    await world.settle()
    expect(await turnFor(arjun, id, 'story')).toMatchObject({ readAloud: null, understanding: null })
  })
})
