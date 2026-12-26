import { describe, expect, it } from 'vitest'
import { compare } from '../../scripts/integrate/both.js'
import type { Backend } from '../../scripts/integrate/comment-backend.js'
import { commentText } from '../../scripts/integrate/comment.js'
import { split } from '../../scripts/integrate/split.js'
import { readResult } from '../../scripts/integrate/untrusted.js'
import { flow, result } from '../support/integrate'

/** Attacks on screens and backend in one pull request. */
const tree = (files: Record<string, string>) =>
  Object.entries(files).map(([path, sha]) => ({ path, sha, type: 'blob', mode: '100644' }))
const BASE = { 'api/src/index.ts': 'a1', 'api/wrangler.jsonc': 'w1' }
const splits = (own: Record<string, string>, now: Record<string, string> = BASE) =>
  split({ before: tree(BASE), main: tree(now), own: tree(own) })

const played = (flows: object[], more: object = {}) => ({ flows, gaps: [], error: '', ...more })
const backend = (more: Partial<Backend> = {}): Backend => ({
  ...{ files: ['api/src/mood.ts'], tests: [], byHand: [], clash: [], seen: [], isWhole: true },
  ...{ branch: 'ours', verified: null },
  ...more,
})
const about = (both: object | undefined, some: Partial<Backend> = {}) =>
  commentText({
    ...{ result: readResult(JSON.stringify(result({ both }))), designs: ['grey'], commit: 'abcdef0123' },
    ...{ runUrl: 'https://github.test/family/anvaya/actions/runs/77', pictures: new Map<string, string>() },
    ...{ issues: [], note: '', backend: backend(some) },
    ...{ number: 12, home: 'https://github.test/family/anvaya' },
  })

describe('what goes into the branch of the backend', () => {
  it('never takes over unseen what decides how and where the backend goes live', () => {
    const { backend, byHand } = splits({ ...BASE, 'api/wrangler.jsonc': 'x9' })
    expect(byHand).toEqual(['api/wrangler.jsonc'])
    expect(backend).toEqual([])
  })

  it.each([
    ['a file where main has made a folder', 'api/mood', 'api/mood/words.ts'],
    ['a folder where main has made a file', 'api/mood/words.ts', 'api/mood'],
  ])('is no clean split when it would put %s', (_what, ours, theirs) => {
    const { clash } = splits({ ...BASE, [ours]: 'x1' }, { ...BASE, [theirs]: 'x2' })
    expect(clash).toEqual([ours])
  })

  it('is still clean when only our own folder takes the place of a file that main hasn’t touched', () => {
    const { clash, backend } = split({
      before: tree({ 'api/mood': 'x1' }),
      main: tree({ 'api/mood': 'x1' }),
      own: tree({ 'api/mood/a.ts': 'x2' }),
    })
    expect([clash, backend.length]).toEqual([[], 2])
  })

  it('names a change to what tells every coding model how to work here', () => {
    for (const path of [
      'AGENTS.md',
      'api/CLAUDE.md',
      '.claude/skills/mine/SKILL.md',
      '.github/copilot-instructions.md',
    ]) {
      expect(splits({ ...BASE, [path]: 'x9' }).byHand).toEqual([path])
    }
    expect(splits({ ...BASE, 'docs/A.md': 'x9', 'README.md': 'x9' }).byHand).toEqual([])
  })
})

describe('what is said about two backends', () => {
  const main = played([flow({ stoppedAt: null }), flow({ id: 'help', stoppedAt: null, help: 'lines' })])

  it('a backend that takes the helplines away breaks something', () => {
    const own = played([flow({ stoppedAt: null }), flow({ id: 'help', stoppedAt: null, help: 'words' })])
    const [design] = readResult(JSON.stringify(result({ both: { main, own } })))?.designs ?? []
    if (!design?.both) throw new Error('Expected both')
    expect(compare(design.both.main, design.both.own).verdict).toBe('breaks')
  })

  it('doesn’t say that all works with main when a flow was never played with it', () => {
    const own = played([flow({ stoppedAt: null }), flow({ id: 'answer', stoppedAt: null })])
    expect(about({ main: played([flow({ stoppedAt: null })]), own })).not.toContain('They work with `main` as it is')
  })
})

it('hundreds of files in new folders don’t push the rest out of the comment', () => {
  const seen = Array.from(
    { length: 500 },
    (_, i) => `\`api/${'x'.repeat(100)}${String(i)}/a.ts\` is in a folder that \`main\` doesn’t have`,
  )
  expect(
    about({ main: played([flow({ stoppedAt: null })]), own: played([flow({ stoppedAt: null })]) }, { seen }),
  ).toContain('Everything from this run')
})

it('a flow that was played with only one backend is in the table', () => {
  const own = played([flow({ stoppedAt: null }), flow({ id: 'answer', stoppedAt: null })])
  expect(about({ main: played([flow({ stoppedAt: null })]), own })).toMatch(/\| wasn’t played \| to the end \|/)
})
