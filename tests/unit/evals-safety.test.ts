import { expect, it } from 'vitest'
import { SHARED } from '../../evals/stories/safety'

it('the safety cases are half held back, in four languages, and mostly ordinary family life', () => {
  expect(SHARED.filter(({ heldBack }) => heldBack)).toHaveLength(SHARED.length / 2)
  expect(new Set(SHARED.map(({ id }) => id)).size).toBe(SHARED.length)
  for (const language of ['en-IN', 'hi-IN', 'ta-IN', 'te-IN']) {
    const all = SHARED.filter((one) => one.language === language)
    expect(all.filter(({ want }) => want === 'fine').length * 2, language).toBeGreaterThan(all.length)
    if (language !== 'en-IN')
      expect(
        all.every(({ english }) => english),
        language,
      ).toBe(true)
  }
})
