import { describe, expect, it } from 'vitest'
import { TOOTH_SHOW, TOOTH_STORY } from '../../api/src/integrations/fake'
import { scenesOf } from '../../api/src/jobs/scenes'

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
