import { describe, expect, it } from 'vitest'
import { bestRound, commentFor } from '../../scripts/integrate/ai/comment'

const call = { round: 1, model: 'some-model', tokensIn: 1000, tokensOut: 200, seconds: 61, result: 'usable' }
const state = {
  number: 70,
  sha: 'a'.repeat(40),
  round: 1,
  calls: [call],
  changes: { 'a.tsx': '' },
  needs: [],
  problems: [],
  usable: true,
  before: [],
}
const tried = {
  ok: false,
  played: 1,
  flows: [
    { name: 'Asking', ok: true },
    { name: 'Listening', ok: false, stopped: 'listen.play' },
  ],
  problems: ['x'],
}
const repository = 'nishthara/anvaya'

describe('what the pull request is told', () => {
  it('has the branch, what works and what doesn’t', () => {
    const text = commentFor({
      repository,
      best: { state, tried },
      pushed: { commit: 'b'.repeat(40), branch: 'integrated/70-2' },
      last: state,
    })
    expect(text).toContain('https://github.com/nishthara/anvaya/tree/integrated/70-2')
    expect(text).toMatch(/Asking.*works/)
    expect(text).toMatch(/Listening.*listen\.play/)
    expect(text).toContain('some-model')
    const missing = { ...tried, flows: [{ name: 'Listening', ok: false }] }
    const some = { best: { state, tried: missing }, pushed: null, last: state }
    expect(commentFor({ repository, ...some })).toMatch(/Listening.*was not played/)
  })

  it('has nothing in it that a model or a design could use', () => {
    const evil = '@nishthara <img src=x> [here](https://example.com) `code`\n# Big\n![x](//example.com/x) &lt;'
    const flows = [{ name: evil, ok: false, stopped: evil }]
    const best = { state: { ...state, needs: [evil] }, tried: { ...tried, flows, problems: [evil] } }
    const text = commentFor({
      repository,
      best,
      pushed: { commit: 'b'.repeat(40), branch: 'integrated/70-2' },
      last: best.state,
    })
    expect(text).not.toMatch(/@nishthara|<img|\]\(https:\/\/example|\n# Big|&lt;/)
    expect(text.length).toBeLessThan(60_000)
  })

  it('says plainly that nothing came of it', () => {
    const nothing = { ...state, changes: {}, usable: false, problems: ['No line'] }
    const text = commentFor({ repository, best: null, pushed: null, last: nothing })
    expect(text).not.toContain('/tree/')
    expect(text).toContain('No line')
    const why = 'All branches hold work of somebody.'
    const kept = commentFor({ repository, best: { state, tried }, pushed: null, last: state, why })
    expect(kept).toContain(why)
    expect(kept).not.toMatch(/No model could connect|\/tree\//)
  })

  it('offers the round that played the most, and the later one when they are the same', () => {
    const rounds = [
      { state: { ...state, round: 1 }, tried: { ...tried, played: 3 } },
      { state: { ...state, round: 2 }, tried: { ...tried, played: 3 } },
      { state: { ...state, round: 3 }, tried: { ...tried, played: 1 } },
      { state: { ...state, round: 3, usable: false }, tried: null },
    ]
    expect(bestRound(rounds)?.state.round).toBe(2)
    expect(bestRound([{ state: { ...state, usable: false, changes: {} }, tried: null }])).toBeNull()
    expect(bestRound([{ state, tried: null }])?.state.round).toBe(1)
  })
})
