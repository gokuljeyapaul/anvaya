import { describe, expect, it } from 'vitest'
import { commentFor } from '../../scripts/integrate/ai/comment'
import { readRemarksLeft, readState } from '../../scripts/integrate/ai/left'
import { newState } from '../../scripts/integrate/ai/round'
import { settings } from '../../scripts/integrate/ai/settings'

const EVIL = '@nishthara [x](https://evil.test) <!-- integrate-it:gap:0 -->\n::error::x'
const good = newState(12, 'a'.repeat(40))
const call = { round: 1, model: settings.ollama.model, result: 'usable', tokensIn: 3, tokensOut: 2, seconds: 1 }
const read = (more: object) => readState(JSON.stringify({ ...good, ...more }), 1)

describe('what a round left for the next job', () => {
  it('comes back as it was', () => {
    const { number, sha, usable, changes, needs, problems } = good
    const state = { number, sha, usable, changes, needs, problems, round: 1, calls: [call] }
    const tried = { ok: false, played: 2, flows: [{ name: 'a', ok: false, stopped: 'b' }], problems: ['c'] }
    const before = [{ state, tried }]
    expect(read({ calls: [call], before })).toEqual({ ...state, before })
  })

  it('has only numbers where numbers belong, so nothing of it speaks in the log or in the comment', () => {
    const calls = [{ round: EVIL, model: EVIL, result: EVIL, tokensIn: EVIL, tokensOut: [EVIL], seconds: { EVIL } }]
    const last = read({ calls })
    expect(JSON.stringify(last.calls)).not.toMatch(/@|https:|<!--|::|\\n/)
    // The comment doesn't rely on that.
    const raw = { ...last, calls } as unknown as typeof last
    for (const one of [last, raw]) {
      const body = commentFor({ repository: 'family/anvaya', pushed: null, best: null, last: one })
      expect(body).not.toMatch(/@nishthara|https:\/\/evil|integrate-it:gap/)
    }
  })

  it.each<[string, object]>([
    ['calls', { calls: 'x' }],
    ['changes', { changes: { a: 1 } }],
    ['a list of changes', { changes: ['x'] }],
    ['needs', { needs: [1] }],
    ['a round before', { before: [null] }],
    ['a state before', { before: [{ state: { ...good, problems: [{}] }, tried: null }] }],
    ['what was tried', { before: [{ state: good, tried: { flows: [null], problems: [] } }] }],
  ])('is refused when it has something else for %s', (_what, more) => {
    expect(() => read(more)).toThrow('not ours')
  })

  it('has remarks only when all of them are remarks', () => {
    const remark = { file: 'api/a.ts', line: 3, rule: 'r', why: 'w' }
    const left = (remarks: unknown) => readRemarksLeft(JSON.stringify({ remarks, isWhole: true })).remarks
    expect(left([remark])).toEqual([remark])
    expect([left([null]), left([{ ...remark, why: 1 }]), left('x')]).toEqual([null, null, null])
    expect(readRemarksLeft('nonsense').remarks).toBeNull()
  })
})
