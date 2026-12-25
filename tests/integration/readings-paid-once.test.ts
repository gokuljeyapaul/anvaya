import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { daysPass, everything } from '../support/housekeeping'
import { hoursPass } from '../support/events'
import { must } from '../support/people'
import {
  askFor,
  BRIDGE,
  hears,
  HER_SAMPLE,
  lends,
  LONG,
  readingsIn,
  readingWorld,
  seeReading,
  SQUIRREL,
} from '../support/readings'
import type { ReadingWorld } from '../support/readings'
import type { World } from '../support/world'

const spentIn = async (world: World) =>
  (await world.db.query<{ paise: number }>('select coalesce(sum(paise), 0)::int as paise from spending')).rows[0]?.paise
const costOf = (texts: string[]) => texts.reduce((sum, text) => sum + Math.ceil((text.length * 200) / 1000), 0)

let family: ReadingWorld
const start = async (dailyLimitPaise?: number) => {
  family = await readingWorld(dailyLimitPaise === undefined ? {} : { dailyLimitPaise })
  await lends(family.world, family.kamala.call, [family.circle])
}
beforeEach(() => start())
const statusOf = async (id: string) => must(await seeReading(family.arjun, id)).status
/** The regular catch-up, a few times over. */
const later = async (times = 4) => {
  for (let time = 0; time < times; time += 1) {
    await hoursPass(family.world.db, 3, ['event'])
    await family.world.tick()
  }
}
const spokenTexts = () => family.voices.spoken.map(({ text }) => text)

describe('a long tale', () => {
  afterEach(() => {
    // Whatever failed, nobody learns whose voice or which words.
    const shown = family.world.problems.map(String).join(' ')
    for (const word of ['Kamala', 'monkeys', family.kamala.id]) expect(shown).not.toContain(word)
  })

  it('is read in pieces Sarvam can take, word for word, with the sample each time', async () => {
    const { world, voices, arjun, circle, kamala } = family
    const { id } = must(await askFor(arjun, circle, { what: LONG, voiceOf: kamala.id }))
    await world.settle()
    expect(voices.spoken.length).toBeGreaterThan(Math.floor(BRIDGE.length / 1000))
    for (const { text, sample } of voices.spoken) {
      expect(text.length).toBeLessThanOrEqual(1000)
      // A pause in the middle of a sentence would sound wrong.
      expect(text.trim()).toMatch(/\.$/)
      expect(sample).toBe(HER_SAMPLE)
    }
    expect(spokenTexts().join(' ').replaceAll(/\s+/g, ' ')).toBe(BRIDGE)
    expect(await hears(world, arjun, id)).toBe(voices.spoken.map(({ text }) => `copied(${text})`).join(''))
    expect(await spentIn(world)).toBe(costOf(spokenTexts()))
    // The sample and the reading, and no pieces left behind.
    expect(world.files.stored.size).toBe(2)
  })

  it('goes on where it stopped when a piece fails, and pays for no piece twice', async () => {
    const { world, voices, arjun, circle, kamala } = family
    let fails = 1
    voices.whileReading = () => {
      if (voices.spoken.length === 3 && fails-- > 0) throw new Error(`Kamala is down: ${BRIDGE}`)
    }
    const { id } = must(await askFor(arjun, circle, { what: LONG, voiceOf: kamala.id }))
    await world.settle()
    await later()
    expect(await statusOf(id)).toBe('ready')
    const pieces = [...new Set(spokenTexts())]
    expect(pieces.length).toBeGreaterThan(2)
    expect(voices.spoken).toHaveLength(pieces.length + 1)
    expect(await hears(world, arjun, id)).toBe(pieces.map((text) => `copied(${text})`).join(''))
  })

  it('waits for tomorrow when the money of the day runs out half way, and then finishes', async () => {
    await start(costOf([BRIDGE]) - 100)
    const { world, voices, arjun, circle, kamala } = family
    const { id } = must(await askFor(arjun, circle, { what: LONG, voiceOf: kamala.id }))
    await world.settle()
    const today = voices.spoken.length
    expect(today).toBeGreaterThan(0)
    expect(await statusOf(id)).toBe('daily_limit')
    expect(must(await seeReading(arjun, id)).url).toBeNull()
    await later()
    expect(voices.spoken).toHaveLength(today)
    for (const table of ['spending', 'spending_share']) await world.db.query(`update ${table} set day = day - 1`)
    await later()
    expect(await statusOf(id)).toBe('ready')
    expect(new Set(spokenTexts()).size).toBe(voices.spoken.length)
  })
})

describe('the same reading asked for again', () => {
  it('is there already, for everyone in the circle, even when two ask at once', async () => {
    const { world, arjun, circle, kamala } = family
    const wish = { voiceOf: kamala.id }
    const first = await Promise.all([askFor(arjun, circle, wish), askFor(kamala.call, circle, wish)])
    await world.settle()
    const ids = [...first, await askFor(kamala.call, circle, wish)].map((asked) => must(asked).id)
    await world.settle()
    expect(new Set(ids).size).toBe(1)
    expect(spokenTexts()).toEqual([SQUIRREL])
    expect(await readingsIn(arjun, circle)).toHaveLength(1)
  })

  it('is a new one in another voice or another language', async () => {
    const { world, voices, arjun, circle, kamala } = family
    for (const wish of [{ voiceOf: kamala.id }, {}, { language: 'ta-IN' }]) must(await askFor(arjun, circle, wish))
    await world.settle()
    expect(voices.spoken.map(({ language, sample }) => [language, sample !== null])).toEqual([
      ['en-IN', true],
      ['en-IN', false],
      ['ta-IN', false],
    ])
  })

  it('is a copied one once she has said yes, though a standard one was there', async () => {
    const { world, arjun, circle, kamala } = await readingWorld()
    const standard = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    await lends(world, kamala.call, [circle])
    const copied = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    expect([standard.voice.kind, copied.voice.kind]).toEqual(['standard', 'copied'])
    expect(copied.id).not.toBe(standard.id)
  })

  it('starts afresh when it had failed for good', async () => {
    const { world, voices, arjun, circle, kamala } = family
    voices.whileReading = () => {
      throw new Error('Down')
    }
    const { id } = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    await later(8)
    expect(await statusOf(id)).toBe('failed')
    const tries = voices.spoken.length
    expect(tries).toBeLessThanOrEqual(5)
    await later(8)
    expect(voices.spoken).toHaveLength(tries)

    voices.whileReading = () => undefined
    const again = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    expect(await statusOf(again.id)).toBe('ready')
    expect(await readingsIn(arjun, circle)).toHaveLength(1)
  })
})

it('a finished reading is still there after years of clean-ups, and is never paid for again', async () => {
  const { world, voices, arjun, circle, kamala } = family
  const { id } = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
  await world.settle()
  const files = [...world.files.stored]
  for (const days of [2, 40, 4000]) {
    await daysPass(world, days)
    expect(await world.cleanUp()).toMatchObject({ missingFiles: 0 })
    await world.tick()
  }
  expect([...world.files.stored]).toEqual(files)
  expect(await statusOf(id)).toBe('ready')
  expect(must(await askFor(arjun, circle, { voiceOf: kamala.id })).id).toBe(id)
  await world.settle()
  expect(voices.spoken).toHaveLength(1)
  expect(Object.keys(await everything(world))).not.toHaveLength(0)
})
