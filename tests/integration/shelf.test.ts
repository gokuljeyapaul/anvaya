import { Language } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { arjunStartsACircle, must } from '../support/people'
import { askFor, listenTo, readingWorld, seeTales, SHORT } from '../support/readings'
import { createWorld } from '../support/world'

/** The languages Sarvam can copy a voice in, in Anvaya's own list. */
const COPIED = ['as', 'bn', 'en', 'gu', 'hi', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te'].map((one) => `${one}-IN`)

it('shows what is on the shelf, with each title in its own language, to someone signed in', async () => {
  const { world, arjun } = await readingWorld()
  const { items: tales } = must(await seeTales(arjun))
  expect(tales).toHaveLength(2)
  expect(tales.find(({ id }) => id === SHORT.taleId)?.languages).toEqual([
    { language: 'en-IN', title: 'The squirrel' },
    { language: 'ta-IN', title: 'அணில்' },
  ])
  expect(await seeTales(world.browser())).toEqual({ ok: false, error: 'sign_in_required' })
})

it('has a real shelf, where every tale can be read in every language it is offered in', async () => {
  const world = await createWorld({ dailyLimitPaise: 1_000_000 })
  const voices = listenTo(world.ai)
  const { arjun, circle } = await arjunStartsACircle(world)
  const { items: tales } = must(await seeTales(arjun))
  expect(tales.length).toBeGreaterThan(0)
  expect(new Set(tales.map(({ id }) => id)).size).toBe(tales.length)
  for (const { id, languages } of tales) {
    expect(languages.length).toBeGreaterThan(0)
    for (const { language, title } of languages) {
      expect(Language.options).toContain(language)
      expect(COPIED).toContain(language)
      expect(title.trim()).not.toBe('')
      must(await askFor(arjun, circle, { what: { kind: 'tale', taleId: id }, language }))
    }
  }
  await world.settle()
  for (const { text } of voices.spoken) expect(text.trim()).not.toBe('')
  expect(voices.spoken.length).toBeGreaterThanOrEqual(tales.length)
  expect(world.problems).toEqual([])
})
