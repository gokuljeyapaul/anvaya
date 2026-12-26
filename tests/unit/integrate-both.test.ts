import { describe, expect, it } from 'vitest'
import { compare, gapsOf } from '../../scripts/integrate/both.js'

const flow = (id: string, stoppedAt: number | null) => ({ id, stoppedAt, steps: [] })
const played = (ask: number | null, more: object = {}) => ({ flows: [flow('ask', ask)], gaps: [], error: '', ...more })
const gap = { kind: 'unknown', method: 'GET', route: '/v1/moods', status: 404, flow: 'ask', step: 2 }
const broken = { flows: [], gaps: [], error: '"mood" is not exported by shared/src/index.ts' }

describe('the same screens with main’s backend and with the pull request’s', () => {
  it.each([
    ['both play to the end', played(null), played(null), 'not-needed', 'main'],
    ['only the new one plays to the end', played(4), played(null), 'needed', 'own'],
    ['the new one gets further', played(4), played(7), 'needed', 'own'],
    ['only the old one plays to the end', played(null), played(3), 'breaks', 'main'],
    ['the old one gets further', played(5), played(3), 'breaks', 'main'],
    ['both stop at the same step', played(4), played(4), 'neither', 'own'],
    ['they can’t be built with the old one', broken, played(null), 'needed', 'own'],
    ['they can’t be built with the new one', played(null), broken, 'breaks', 'main'],
    ['they can’t be built with either', broken, broken, 'neither', 'own'],
    ['something is asked that only the new one knows', played(null, { gaps: [gap] }), played(null), 'needed', 'own'],
    ['the new one no longer knows something', played(null), played(null, { gaps: [gap] }), 'breaks', 'main'],
    ['neither knows something', played(null, { gaps: [gap] }), played(null, { gaps: [gap] }), 'not-needed', 'main'],
  ])('%s', (_what, main, own, verdict, filmWith) => {
    expect(compare(main, own)).toMatchObject({ verdict, filmWith, flows: [{ id: 'ask', verdict }] })
  })

  it('says it for each flow, and the worst for all of them', () => {
    const flows = (ask: number | null, answer: number | null, listen: number | null) => ({
      ...{ flows: [flow('ask', ask), flow('answer', answer), flow('listen', listen)], gaps: [], error: '' },
    })
    const verdicts = (main: object, own: object) => {
      const { verdict, flows } = compare(main as never, own as never)
      return [verdict, ...flows.map((one) => one.verdict)]
    }
    expect(verdicts(flows(null, 2, 3), flows(3, null, 3))).toEqual(['breaks', 'breaks', 'needed', 'neither'])
    expect(verdicts(flows(null, 2, 3), flows(null, null, 3))).toEqual(['needed', 'not-needed', 'needed', 'neither'])
    // A flow that isn't built yet says nothing about the backend.
    expect(verdicts(flows(null, null, 3), flows(null, null, 3))).toEqual([
      'not-needed',
      'not-needed',
      'not-needed',
      'neither',
    ])
  })

  it('says that nobody knows about a flow that was only played with one of them', () => {
    expect(compare(played(null), { flows: [flow('listen', null)], gaps: [], error: '' })).toMatchObject({
      verdict: 'unknown',
      flows: [
        { id: 'ask', main: Infinity, own: null, verdict: 'unknown' },
        { id: 'listen', main: null, own: Infinity, verdict: 'unknown' },
      ],
    })
  })
})

describe('what becomes an issue', () => {
  const other = { kind: 'marked', words: 'A mood', flow: 'ask', step: 1 }

  it('is only what neither backend can do, because the rest is in the pull request', () => {
    const [main, own] = [played(null, { gaps: [gap, other] }), played(null, { gaps: [other] })]
    expect(gapsOf({ gaps: [gap, other], both: { main, own } })).toEqual([other])
    expect(gapsOf({ gaps: [other], both: { main: own, own: main } })).toEqual([other])
  })

  it('is what the other one lacks when one can’t be built, and what was filmed when there is only one', () => {
    const own = played(null, { gaps: [gap] })
    expect(gapsOf({ gaps: [], both: { main: broken, own } })).toEqual([gap])
    expect(gapsOf({ gaps: [], both: { main: own, own: broken } })).toEqual([gap])
    expect(gapsOf({ gaps: [other] })).toEqual([other])
  })
})
