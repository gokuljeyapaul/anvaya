import { describe, expect, it, vi } from 'vitest'
import { AiFailed } from '../../api/src/integrations/ports'
import { anvayaSettingsIn } from '../../api/src/anvaya-settings'
import { PASSWORD } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { allowsAi, clip, household, startHelper, tellHelper } from '../support/helper'
import { daysPass } from '../support/housekeeping'
import { allowAi, catchUp, draftWorld, readLetterIn, spentIn, startDraft, times } from '../support/letter-drafts'
import { newPerson, relativeIn } from '../support/circles'
import { twoWriters, writeTo, writeToAll } from '../support/letters'
import { SPOKEN } from '../support/made/sound'
import { arjunAsksAppa, must } from '../support/people'
import { askFor, LONG, readingWorld, SHORT } from '../support/readings'
import { LINK_SECRET } from '../support/live'
import { askerCalled, asksAloud, recordsALetter } from '../support/sounds'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 60_000 })
const A_MINUTE = 49
const HALF_AN_HOUR = 30 * A_MINUTE
/** For looking at all of it first, which isn't what this is about. */
const ENOUGH = { safetyPersonDailyPaise: 20_000, safetyDailyLimitPaise: 40_000 }

/** What one person made can't use up the day of everybody else. */
describe("one person's share of the day", () => {
  it('is 20 of the 75 rupees, unless somebody sets it', () => {
    const given = { LINK_SECRET, WEB_ORIGIN: 'https://anvaya.test' }
    expect(anvayaSettingsIn(given)).toMatchObject({ dailyLimitPaise: 7500, dailySharePaise: 2000 })
    expect(anvayaSettingsIn({ ...given, DAILY_SHARE_INR: '5' })).toMatchObject({ dailySharePaise: 500 })
    for (const wrong of ['-1', 'lots', '']) {
      const settings = () => anvayaSettingsIn({ ...given, DAILY_SHARE_INR: wrong })
      if (wrong === '') expect(settings()).toMatchObject({ dailySharePaise: 2000 })
      else expect(settings).toThrow(/DAILY_SHARE_INR/)
    }
  })

  it('runs out for a stranger, and leaves the rest for a family', async () => {
    const world = await createWorld({ ...ENOUGH, dailySharePaise: 2000 })
    const [stranger, arjun] = [await askerCalled(world, 'Stranger'), await askerCalled(world, 'Arjun')]
    world.ai.transcript = { language: 'en-IN', words: [{ text: 'x', startMs: 0, endMs: 30 * 60_000 }] }
    for (let i = 0; i < 6; i += 1) await asksAloud(world, stranger, { minutes: 30 })
    await world.settle()
    await world.tick()
    expect(await spentIn(world)).toBeLessThanOrEqual(2000)
    expect(await spentIn(world)).toBeGreaterThanOrEqual(HALF_AN_HOUR)

    world.ai.calls.length = 0
    const { threadId } = await asksAloud(world, arjun, { minutes: 30 })
    await world.settle()
    expect(world.ai.calls).toContain('transcribe')
    expect(must(await arjun.call('seeThread', { threadId })).turns[0]?.understanding?.status).toBe('ready')

    // Tomorrow the stranger has a share again.
    world.ai.calls.length = 0
    await daysPass(world, 1)
    await world.tick()
    expect(world.ai.calls).toContain('transcribe')
  })

  it('never makes the day itself bigger', async () => {
    const world = await createWorld({ ...ENOUGH, dailyLimitPaise: 2 * HALF_AN_HOUR, dailySharePaise: HALF_AN_HOUR })
    world.ai.transcript = { language: 'en-IN', words: [{ text: 'x', startMs: 0, endMs: 30 * 60_000 }] }
    for (const name of ['Arjun', 'Meera', 'Kavya', 'Diya']) {
      await asksAloud(world, await askerCalled(world, name), { minutes: 30 })
    }
    await world.settle()
    await world.tick()
    expect(world.ai.calls.filter((call) => call === 'transcribe')).toHaveLength(2)
    expect(await spentIn(world)).toBeLessThanOrEqual(2 * HALF_AN_HOUR)
  })

  it('gets back what was set aside for nothing', async () => {
    const world = await createWorld({ ...ENOUGH, dailySharePaise: HALF_AN_HOUR })
    const arjun = await askerCalled(world, 'Arjun')
    const start = world.ai.speech.startTranscription.bind(world.ai.speech)
    // Sarvam is too busy to begin, and asks nothing for that.
    let refused = 0
    world.ai.speech.startTranscription = () => {
      refused += 1
      return Promise.reject(new AiFailed('busy', { charged: false, next: 'give_up' }))
    }
    for (let i = 0; i < 4; i += 1) {
      await asksAloud(world, arjun, { minutes: 30 })
      await world.settle()
    }
    expect(refused).toBe(4)
    expect(await spentIn(world)).toBe(0)
    world.ai.speech.startTranscription = start
    await asksAloud(world, arjun, { minutes: 30 })
    await world.settle()
    expect(world.ai.calls).toContain('transcribe')
  })

  it("is the teller's for a story, not that of whoever asked for it", async () => {
    const world = await createWorld({ ...ENOUGH, dailySharePaise: HALF_AN_HOUR })
    world.ai.transcript = { language: 'ta-IN', words: [{ text: 'x', startMs: 0, endMs: 30 * 60_000 }] }
    const asked = await arjunAsksAppa(world)
    const appa = world.browser(asked.linkUrl)
    const file = SPOKEN['audio/webm']({ minutes: 30 })
    const { audioId, uploadUrl } = must(
      await appa('startAnswerUpload', { contentType: 'audio/webm', bytes: file.length }),
    )
    world.upload(uploadUrl, file)
    must(await appa('answer', { audioId, aiAllowed: true }))
    await world.settle()
    await world.tick()
    expect([...new Set(world.ai.calls)]).toEqual(['transcribe'])

    world.ai.transcript = { language: 'en-IN', words: [{ text: 'x', startMs: 0, endMs: 1000 }] }
    await allowsAi(asked.arjun)
    const arjun = {
      call: asked.arjun,
      id: asked.thread.askedBy.personId,
      circle: asked.circle,
      tellerId: asked.thread.teller.personId,
    }
    const { threadId } = await asksAloud(world, arjun, { minutes: 20 })
    await world.settle()
    expect(must(await asked.arjun('seeThread', { threadId })).turns[0]?.understanding?.status).toBe('ready')
  })

  it("is the writer's for a letter", async () => {
    const world = await draftWorld({ dailySharePaise: 30 * 50 })
    const [paati, meera] = [await newPerson(world, 'Paati'), await newPerson(world, 'Meera')]
    const dictates = async ({ call }: typeof paati) => {
      must(await startDraft(call, [await recordsALetter(world, call, 30)]))
      await world.settle()
      return times(world.helpers, 'start_letter')
    }
    for (const { call } of [paati, meera]) await allowAi(call)
    world.helpers.working = true
    expect(await dictates(paati)).toBe(1)
    expect(await dictates(paati)).toBe(1)
    expect(await dictates(meera)).toBe(2)
  })

  it("is the reader's for a letter in another language", async () => {
    const family = async (options: Parameters<typeof draftWorld>[0]) => {
      const world = await draftWorld(options)
      const writers = await twoWriters(world)
      const kavya = await relativeIn(world, writers.circle, 'Kavya')
      await allowAi(writers.arjun.call)
      await allowAi(writers.meera.call)
      const reads = async ({ call }: Pick<typeof kavya, 'call'>, id: string) => {
        must(await readLetterIn(call, id, 'ta-IN'))
        await catchUp(world)
        return must(await readLetterIn(call, id, 'ta-IN')).status
      }
      return { world, ...writers, kavya, reads }
    }
    const LETTER = 'The mangoes came, and I thought of you.'
    const first = await family({})
    const { id } = must(await writeToAll(first.arjun.call, first.circle, LETTER))
    expect(await first.reads(first.meera, id)).toBe('ready')
    const one = await spentIn(first.world)
    expect(one).toBeGreaterThan(0)

    const { arjun, meera, kavya, circle, reads } = await family({ dailySharePaise: one })
    const letters: string[] = []
    for (let i = 0; i < 2; i += 1) letters.push(must(await writeToAll(arjun.call, circle, LETTER)).id)
    const [a = '', b = ''] = letters
    expect(await reads(meera, a)).toBe('ready')
    expect(await reads(meera, b)).toBe('daily_limit')
    // Somebody else who asks isn't held up by that.
    expect(await reads(kavya, b)).toBe('ready')
    // And it cost the writer nothing.
    const { id: reply } = must(await writeTo(meera.call, circle, arjun, LETTER))
    expect(await reads(arjun, reply)).toBe('ready')
  })

  it('belongs to whoever asked for a tale to be read', async () => {
    const { world, voices, arjun, circle, kamala } = await readingWorld({ dailySharePaise: 300 })
    must(await askFor(arjun, circle, { what: LONG }))
    await world.settle()
    const theirs = voices.spoken.length
    // Too long for one share.
    expect(await spentIn(world)).toBeLessThanOrEqual(300)
    must(await askFor(kamala.call, circle, { what: SHORT }))
    await world.settle()
    expect(voices.spoken.length).toBeGreaterThan(theirs)
    expect(voices.spoken.at(-1)?.text).toMatch(/squirrel/)
  })

  it('belongs to whoever talks to the helper', async () => {
    const world = await createWorld({ ...ENOUGH, dailySharePaise: 60 })
    const { paati, meera } = await household(world)
    await allowsAi(meera.call)
    const talks = async ({ call }: typeof paati, often: number) => {
      const { conversationId } = must(await startHelper(call))
      for (let i = 0; i < often; i += 1) {
        world.helper.words.push('Hmm')
        await tellHelper(call, conversationId, { kind: 'said', audioId: await clip(world, call), pendingId: null })
        world.helper.words.length = 0
      }
      return world.helper.heard.length
    }
    const hers = await talks(paati, 5)
    expect(hers).toBeGreaterThan(0)
    expect(hers).toBeLessThan(5)
    expect(await talks(meera, 1)).toBe(hers + 1)
  })

  it('is not given again, and nothing is forgotten, when they close their account', async () => {
    const world = await createWorld({ ...ENOUGH, dailySharePaise: 2000 })
    world.ai.transcript = { language: 'en-IN', words: [{ text: 'x', startMs: 0, endMs: 30 * 60_000 }] }
    const stranger = await askerCalled(world, 'Stranger')
    await asksAloud(world, stranger, { minutes: 30 })
    await world.settle()
    const before = await spentIn(world)
    expect(before).toBeGreaterThanOrEqual(HALF_AN_HOUR)
    must(await closeCircle(stranger.call, stranger.circle, stranger.circle.name, { password: PASSWORD }))
    must(await closeAccount(stranger.call, { password: PASSWORD }))
    await world.settle()
    expect(await spentIn(world)).toBe(before)
    // And what is left says nothing about them.
    const { rows } = await world.db.query<{ row: string }>('select to_jsonb(one)::text as row from spending one')
    expect(JSON.stringify(rows)).not.toContain(stranger.id)
  })
})
