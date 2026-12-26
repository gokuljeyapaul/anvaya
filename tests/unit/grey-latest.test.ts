import type { GatheringCard } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { kindOfLatest } from '../../web-grey/src/parts/latest'

const latest = (kind: GatheringCard['latest']['kind'], more: { isSide?: true } = {}) =>
  kindOfLatest({ kind, ...more } as GatheringCard['latest'])

describe('what came last on the card of a gathering', () => {
  it('is a story when somebody told what was asked for, also when somebody else was asked', () => {
    expect(latest('story')).toBe('story')
  })

  it('never calls a side a story', () => {
    expect(latest('story', { isSide: true })).toBe('added')
  })

  it('stays a question or a reply', () => {
    expect([latest('question'), latest('reply')]).toEqual(['question', 'reply'])
  })
})
