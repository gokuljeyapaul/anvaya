import { describe, expect, it } from 'vitest'
import { commentText } from '../../scripts/integrate/comment.js'
import type { Backend } from '../../scripts/integrate/comment-backend.js'
import { readResult } from '../../scripts/integrate/untrusted.js'
import { EVIL, flow, result } from '../support/integrate'

const played = (stoppedAt: number | null, more: object = {}) => ({
  ...{ flows: [flow({ stoppedAt })], gaps: [], error: '' },
  ...more,
})
const backend = (more: Partial<Backend> = {}): Backend => ({
  ...{ files: ['api/src/mood.ts'], tests: [], byHand: [], clash: [], seen: [], isWhole: true },
  ...{ branch: 'ours', verified: null },
  ...more,
})
const about = (both: object | undefined, some: Partial<Backend> | null = {}, designs = ['grey']) =>
  commentText({
    ...{ result: readResult(JSON.stringify(result({ both }))), designs, commit: 'abcdef0123' },
    ...{ runUrl: 'https://github.test/family/anvaya/actions/runs/77', pictures: new Map<string, string>() },
    ...{ issues: [], note: '', backend: some && backend(some) },
    ...{ number: 12, home: 'https://github.test/family/anvaya' },
  })

describe('screens and backend in one pull request', () => {
  it.each([
    [played(null), played(null), /don’t need the change/],
    [played(4), played(null), /need the change.*goes in first/],
    [played(null), played(3), /change to the backend breaks.*Arjun asks Appa.*step 3/],
    [played(4), played(4), /neither backend.*look at the screens first/i],
    [{ flows: [], gaps: [], error: 'nothing' }, played(null), /need the change/],
  ])('says in one sentence what comes first: %#', (main, own, says) => {
    expect(about({ main, own })).toMatch(says)
  })

  it('shows how far each flow came with each backend', () => {
    const text = about({ main: { flows: [], gaps: [], error: '"mood" is not exported' }, own: played(null) })
    expect(text).toContain('| Flow | With the backend of `main` | With the one of this PR |')
    expect(text).toMatch(/\| Arjun asks Appa \| .*can’t be built.* \| .*to the end \|/)
    expect(text).toContain('mood')
    const gap = { kind: 'unknown', method: 'GET', route: '/v1/moods', status: 404, flow: 'ask', step: 2 }
    expect(about({ main: played(null, { gaps: [gap] }), own: played(null) })).toMatch(
      /\| to the end, but a request fails \| .*to the end \|/,
    )
  })

  it('says before everything else that the change takes the helplines away', () => {
    const steps = [{ n: 1, name: 'check.help', says: 'Whom to call' }]
    const help = (more: object) => ({
      flows: [flow({ id: 'help', stoppedAt: null, steps, ...more })],
      gaps: [],
      error: '',
    })
    const [lines, words, none] = [help({ help: 'lines' }), help({ help: 'words' }), help({ stoppedAt: 1 })]
    const lost = /^(?:<!--.*-->\n+)+> 🛑 .*change to the backend.*whom to call/
    for (const own of [words, none]) expect(about({ main: lines, own })).toMatch(lost)
    expect(about({ main: lines, own: words })).toMatch(/\| to the end, but without the helplines \|/)
    for (const own of [lines, none]) expect(about({ main: own, own })).not.toMatch(lost)
    // Nobody can be told anything by screens that can't be built.
    const broken = { flows: [], gaps: [], error: 'It broke' }
    expect(about({ main: lines, own: broken })).toMatch(lost)
  })

  it('says that no checks start for what this job writes there', () => {
    expect(about(undefined)).toMatch(/starts no checks for what a workflow writes.*push once.*close and open/i)
  })

  it('says plainly where it stopped, and blames no request when the other one couldn’t be built', () => {
    const gap = { kind: 'fails', method: 'GET', route: '/v1/moods', status: 500, flow: 'ask', step: 2 }
    const own = played(3, { gaps: [gap] })
    expect(about({ main: played(null), own })).toMatch(/\| to the end \| stops at step 3, and a request fails \|/)
    const broken = { flows: [], gaps: [], error: 'It broke' }
    expect(about({ main: broken, own })).toMatch(/can’t be built with it: It broke \| stops at step 3 \|/)
  })

  it('says only that it can’t be built when nobody knows why', () => {
    const main = { flows: [], gaps: [], error: 'It didn’t start' }
    expect(about({ main, own: played(null) })).toMatch(/\| 🛑 can’t be built with it \| to the end \|/)
  })

  it('doesn’t compare what was only played with one', () => {
    expect(about(undefined)).not.toContain('| Flow |')
    expect(about({ main: played(null) })).not.toContain('| Flow |')
  })

  it.each(EVIL)('repeats nothing that means anything: %j', (error) => {
    const text = about({ main: { flows: [], gaps: [], error }, own: played(null) })
    expect(text).not.toMatch(/@nishthara|https?:\/\/(?:www\.)?evil|www\.evil|<img src=x|\$\(|\$\{\{/)
    expect(text.split('\n').filter((line) => line.startsWith('| Arjun'))).toHaveLength(1)
  })

  it('has the backend’s part in a branch of its own, for a pull request of its own', () => {
    const text = about(undefined)
    expect(text).toContain('[`backend-of/12`](https://github.test/family/anvaya/compare/main...backend-of/12)')
    expect(about(undefined, { branch: 'theirs' })).toMatch(/Somebody has worked on.*backend-of\/12.*stays as it is/)
    expect(about(undefined, { branch: 'failed' })).toMatch(/couldn’t be put into a branch/)
  })

  it('says which files are in the way, and which an owner looks at', () => {
    const text = about(undefined, {
      ...{ clash: ['api/src/index.ts'], branch: '', byHand: ['package.json'], tests: ['tests/unit/mood.test.ts'] },
      seen: ['The number of `db/migrations/0001_moods.sql` is taken in `main`'],
    })
    expect(text).toMatch(/can’t be split.*`api\/src\/index\.ts`.*merge `main`/i)
    expect(text).toMatch(/look at these yourself.*`package\.json`/i)
    expect(text).toMatch(/tests.*`tests\/unit\/mood\.test\.ts`/i)
    expect(text).toContain('The number of `db/migrations/0001_moods.sql` is taken')
    expect(text).not.toContain('compare/main...')
    const many = [...Array(40).keys()].map((n) => `api/src/a${String(n)}.ts`)
    expect(about(undefined, { clash: many, branch: '' })).toMatch(/`api\/src\/a9\.ts` and 30 more/)
  })

  it('links to the usual checks instead of doing them again', () => {
    const url = 'https://github.test/family/anvaya/actions/runs/5/job/6'
    expect(about(undefined, { verified: { how: 'success', url } })).toContain(`[verify](${url}) passed`)
    expect(about(undefined, { verified: { how: 'failure', url } })).toContain(`[verify](${url}) failed`)
    expect(about(undefined, { verified: { how: '', url } })).toContain(`[verify](${url}) isn’t done yet`)
    expect(about(undefined, { verified: null })).toMatch(/`verify` hasn’t run.*meant for `main`/)
  })

  it('checks the backend also when no design is touched, and says nothing about one that isn’t', () => {
    expect(about(undefined, {}, [])).toMatch(/touches neither design[^]*### The backend part/)
    expect(about(undefined, null)).not.toContain('### The backend part')
    expect(about(undefined, { isWhole: false, files: [], branch: '' })).toMatch(/too many files/)
  })
})
