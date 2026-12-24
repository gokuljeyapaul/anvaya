import { describe, expect, it } from 'vitest'
import { TOOTH_SHOW, TOOTH_STORY } from '../../api/src/integrations/fake'
import { textOf } from '../../api/src/jobs/lines'
import { scenesOf } from '../../api/src/jobs/scenes'
import { heard } from '../support/sarvam'

const { words } = TOOTH_STORY
const [tooth, laugh] = TOOTH_SHOW.scenes as Record<string, unknown>[]
const from = (...scenes: unknown[]) => scenesOf(words, { ...TOOTH_SHOW, scenes })

describe('checking scenes', () => {
  it('keeps good scenes in the order they were said', () => {
    expect(from(laugh, tooth)).toEqual([tooth, laugh])
  })

  it('accepts part of a line, but not part of a word', () => {
    expect(from({ ...tooth, quote: 'பல் காணாமல்' })).toHaveLength(1)
    expect(from({ ...tooth, quote: 'காணா' })).toEqual([])
    expect(from({ ...tooth, quote: '...' })).toEqual([])
  })

  it('keeps the first of two scenes that overlap, because only one can play', () => {
    expect(from(tooth, { ...laugh, fromWord: 3 })).toEqual([tooth])
  })

  it('drops a scene with nothing to show, or an action no puppet can do', () => {
    expect(from({ ...tooth, place: 'moon', people: [], objects: [] })).toEqual([])
    expect(from({ ...tooth, action: 'explode' })).toEqual([])
  })

  it('shows at most 3 people and 3 things', () => {
    const crowd = ['child', 'father', 'child', 'mother', 'grandmother', 'grandfather']
    expect(from({ ...tooth, people: crowd })[0]?.people).toEqual(['child', 'father', 'mother'])
  })

  it('shows at most 8 scenes', () => {
    const long = Array.from({ length: 12 }, (_, i) => ({ text: `w${String(i)}`, startMs: i, endMs: i + 1 }))
    const scenes = long.map(({ text }, i) => ({ ...tooth, fromWord: i, toWord: i, quote: text }))
    expect(scenesOf(long, { ...TOOTH_SHOW, scenes })).toHaveLength(8)
  })

  it('survives whatever a model sends', () => {
    expect(from(null, 'scene', {}, { ...tooth, fromWord: -1 }, { ...tooth, fromWord: 3, toWord: 0 }, [])).toEqual([])
    expect(from({ ...tooth, people: 'child', objects: null, imagined: undefined })).toEqual([
      { ...tooth, people: [], objects: [], imagined: false },
    ])
  })
})

describe('a quote that is not quite what he said', () => {
  const SAID = 'வயித்துல பல் மரம் முளைக்கும்னு. பாட்டி சிரிச்சுக்கிட்டே உன்னை மடியில வச்சுக்கிட்டா.'
  const story = heard(SAID).words.map(({ text, start, end }) => ({ text, startMs: start * 1000, endMs: end * 1000 }))
  const TREE = { fromWord: 0, toWord: 3 }
  const LAP = { fromWord: 4, toWord: 8 }
  const quoted = (quote: unknown, range = TREE, more = {}) =>
    scenesOf(story, { ...TOOTH_SHOW, scenes: [{ ...tooth, ...range, ...more, quote }] })

  it('may tidy the spelling of one word in four, and we still show his own', () => {
    expect(quoted('வயிற்றில் பல் மரம் முளைக்கும்னு.')).toMatchObject([{ ...TREE, quote: 'வயித்துல பல் மரம் முளைக்கும்னு.' }])
  })

  it('may not tidy two words in four', () => {
    expect(quoted('வயிற்றில் பல் மரம் முளைக்குமென்று.')).toEqual([])
  })

  it('may not swap one word for another, even in a longer line with the same ending', () => {
    // Paati laughed. She didn't cry.
    expect(quoted('பாட்டி அழுதுக்கிட்டே உன்னை மடியில வச்சுக்கிட்டா.', LAP)).toEqual([])
  })

  it('may not tidy a short quote, where one word is most of it', () => {
    expect(quoted('வயிற்றில் பல்')).toEqual([])
  })

  it.each([
    ['only part of the line', 'பல் மரம்'],
    ['no punctuation', 'வயித்துல பல் மரம் முளைக்கும்னு'],
    ['punctuation of its own', '“வயித்துல, பல் மரம் முளைக்கும்னு!”'],
  ])('is shown as he said it, when the model gives %s', (_what, quote) => {
    expect(quoted(quote)[0]?.quote).toBe(textOf(story.slice(0, 4)))
  })

  it.each([
    ['is about something else', 'அப்பா கடைக்கு போய் வாழைப்பழம் வாங்கினார்'],
    ['comes from another part of the story', 'பாட்டி சிரிச்சுக்கிட்டே உன்னை மடியில வச்சுக்கிட்டா.'],
    ['is empty', ''],
    ['is only spaces', '  '],
    ['is only punctuation', '... “ ” !'],
    ['is missing', undefined],
    ['is not text', 4],
  ])('is dropped when it %s', (_what, quote) => {
    expect(quoted(quote)).toEqual([])
  })

  it.each([
    [0, 9],
    [9, 9],
    [-1, 3],
    [3, 0],
    [0, 2.5],
  ])('is dropped when its words are not in the story: %d to %d', (fromWord, toWord) => {
    expect(quoted(SAID, { fromWord, toWord })).toEqual([])
  })

  it('never lets a tidied or borrowed word stand in for a missing puppet', () => {
    const shown = (missingWord: string) => quoted('வயித்துல பல் மரம் முளைக்கும்னு.', TREE, { missingWord })[0]?.missingWord
    expect(shown('வயித்துல')).toBe('வயித்துல')
    expect(shown('வயிற்றில்')).toBeNull()
    expect(shown('வயி')).toBeNull()
    expect(shown('பாட்டி')).toBeNull()
  })
})
