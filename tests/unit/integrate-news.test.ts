import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { commentText, NOTES, withNote } from '../../scripts/integrate/comment.js'
import { lastIn } from '../../scripts/integrate/news.js'
import { readResult } from '../../scripts/integrate/untrusted.js'
import { EVIL, flow, result, step } from '../support/integrate'

const page = (n: number, name: string, trouble = '') => ({ n, name, says: name, trouble })
const played = (stoppedAt: number | null, pages: ReturnType<typeof page>[]) =>
  result({ flows: [flow({ stoppedAt, steps: [step(1), step(4)] })], tour: [{ id: 'tourmember', steps: pages }] })
const LITTLE = 'There isn’t more on it yet'

const comment = (value: object | null, before = '', commit = 'abcdef0123456789') =>
  commentText({
    result: value === null ? null : readResult(JSON.stringify(value)),
    ...{ designs: ['grey'], commit, runUrl: 'https://github.test/runs/7', pictures: new Map(), issues: [], note: '' },
    last: lastIn(before),
  })

const first = comment(played(2, [page(1, '/circle'), page(2, '/show', LITTLE), page(3, '/old')]))

describe('what a push added', () => {
  it('is nothing to talk about the first time', () => {
    expect(first).not.toContain('Since the last run')
  })

  it('says new pages, what got further, what is better and what isn’t seen any more', () => {
    const text = comment(played(4, [page(1, '/circle'), page(2, '/show'), page(3, '/cocoon')]), first, 'b'.repeat(40))
    expect(text).toContain('**Since the last run, at abcdef0:**')
    expect(text).toContain('🆕 New pages: `/cocoon`')
    expect(text).toMatch(/⬆️ \*\*.*\*\* got further, to step 4/)
    expect(text).toContain('⬆️ Better now: `/show`')
    expect(text).toContain('▫️ Not seen any more: `/old`')
    expect(text).not.toContain('🛑')
  })

  it('says what broke', () => {
    const done = comment(played(null, [page(1, '/circle')]))
    const text = comment(played(2, [page(1, '/circle', 'The backend fails here')]), done)
    expect(text).toMatch(/🛑 \*\*.*\*\* broke: it went to the end, and now only to step 2/)
    expect(text).toContain('🛑 Broke: `/circle`')
  })

  it('says nothing about a page that the time wasn’t enough for, and remembers it', () => {
    const { designs, ...rest } = played(2, [page(1, '/circle')])
    const cut = comment({ ...rest, designs: designs.map((one) => ({ ...one, isCut: true })) }, first)
    expect(cut).not.toContain('Not seen any more')
    expect(lastIn(cut)?.designs[0]?.pages).toEqual(['/circle', '/show', '/old'])
  })

  it('says when there is nothing new', () => {
    const same = played(2, [page(1, '/circle'), page(2, '/show', LITTLE), page(3, '/old')])
    expect(comment(same, first)).toContain('Since the last run, at abcdef0, nothing changed.')
  })

  it('isn’t forgotten when a run films nothing, or when the comment only gets a note', () => {
    const nothing = comment({ version: 1, designs: [], conflict: true }, first, 'c'.repeat(40))
    expect(lastIn(nothing)).toEqual(lastIn(first))
    expect(lastIn(withNote(first, NOTES.made))).toEqual(lastIn(first))
    expect(lastIn(first)?.commit).toBe('abcdef0')
  })

  it('takes nothing from a comment that somebody changed but what it knows', () => {
    const mark = (value: unknown) =>
      `<!-- integrate-it:last:${Buffer.from(JSON.stringify(value)).toString('base64url')} -->`
    const evil = { id: 'grey', flows: { ask: '<b>', evil: 2, listen: 99 }, pages: EVIL, troubled: EVIL }
    expect(lastIn(mark({ commit: 'abcdef0', designs: [evil, { id: '../x' }, null] }))).toEqual({
      commit: 'abcdef0',
      designs: [{ id: 'grey', flows: {}, pages: [], troubled: [] }],
    })
    for (const odd of [null, 7, {}, { commit: '@x', designs: [] }]) expect(lastIn(mark(odd))).toBeNull()
    expect(lastIn('<!-- integrate-it:last:%%% -->')).toBeNull()
  })
})
