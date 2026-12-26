import type { GatheringCard, ThreadId } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { kindOfLatest } from '../../web-grey/src/parts/latest'

const [first, other] = ['first', 'other'] as unknown as [ThreadId, ThreadId]
const latest = (kind: GatheringCard['latest']['kind'], threadId = first, sides = 0) =>
  kindOfLatest({ latest: { kind, threadId } as GatheringCard['latest'], sides }, first)

describe('what came last on the card of a gathering', () => {
  it('is a story when somebody told the one that was asked for', () => {
    expect(latest('story')).toBe('story')
    // Somebody told a side before, and the story comes last.
    expect(latest('story', first, 1)).toBe('story')
    // Somebody else was asked the same.
    expect(latest('story', other)).toBe('story')
  })

  it('never calls a side a story, because the card doesn’t say which it is', () => {
    expect(latest('story', other, 1)).toBe('added')
  })

  it('stays a question or a reply, wherever it is', () => {
    expect([latest('question', other, 1), latest('reply', other, 1)]).toEqual(['question', 'reply'])
  })
})
