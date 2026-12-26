import { beforeAll, describe, expect, it } from 'vitest'
import { REPOSITORY, standInGitHub } from '../support/github-api'
import { result } from '../support/integrate'
import { runWith } from '../support/integrate-run'
import type { GitHub, Plan } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let github: GitHub
beforeAll(async () => void (github = await standInGitHub()))
const run = async (script: string, plan: Plan = {}) => runWith(github, await newFolder(), script, plan)

const BASE = { 'api/src/index.ts': 'a1', 'web-grey/src/ask.tsx': 'w1' }
const OWN = { ...BASE, 'api/src/index.ts': 'a2', 'shared/src/mood.ts': 's1', 'web-grey/src/ask.tsx': 'w2' }
const MAIN = 'aaaaaaaaaa'
const trees = { [MAIN]: BASE, bbbbbbbbbb: BASE, abcdef0123: OWN }
const refs = { main: MAIN }
const writes = (asked: string[]) => asked.filter((one) => !one.startsWith('GET '))
const env = { DESIGNS: 'grey', DRAFT: 'was', FILMS: 'yes', MAY: 'yes', MAIN }

describe('the backend’s part of a pull request', () => {
  it('goes into a branch of its own, made from main, and nothing else does', async () => {
    const { code, said, outputs, now, asked } = await run('split-off', { known: { trees, refs } })
    expect(code, said).toBe(0)
    expect(outputs).toEqual({ main: MAIN, branch: 'ours' })
    expect(writes(asked)).toEqual(['POST /git/trees', 'POST /git/commits', 'POST /git/refs'])
    const [tree, commit, ref] = github.asked.filter(({ method }) => method === 'POST').map(({ body }) => body)
    expect(tree).toEqual({
      base_tree: `tree-of-${MAIN}`,
      tree: [
        { path: 'api/src/index.ts', mode: '100644', type: 'blob', sha: 'a2' },
        { path: 'shared/src/mood.ts', mode: '100644', type: 'blob', sha: 's1' },
      ],
    })
    expect(commit).toMatchObject({ parents: [MAIN] })
    expect(ref).toMatchObject({ ref: 'refs/heads/backend-of/12' })
    expect(now.refs).toMatchObject({ main: MAIN, 'backend-of/12': commit && now.commits.at(-1)?.sha })
  })

  it('never needs force: what is new goes on top, and the same is not written again', async () => {
    const first = (await run('split-off', { known: { trees, refs } })).now
    const known = { trees, refs: first.refs, commits: first.commits }
    const same = await run('split-off', { known })
    expect([same.outputs.branch, same.now.refs]).toEqual(['ours', first.refs])
    expect(writes(same.asked)).toEqual(['POST /git/trees'])

    const more = { ...trees, abcdef0123: { ...OWN, 'api/src/index.ts': 'a3' } }
    const { outputs, now } = await run('split-off', { known: { ...known, trees: more } })
    expect(outputs.branch).toBe('ours')
    expect(now.commits.at(-1)?.parents).toEqual([first.refs['backend-of/12'], MAIN])
    expect(github.asked.find(({ method }) => method === 'PATCH')?.body).toEqual({ sha: now.refs['backend-of/12'] })
  })

  it('is written anew only while nobody else has worked there', async () => {
    const first = (await run('split-off', { known: { trees, refs } })).now
    const { commits } = first
    const newer = { ...trees, abcdef0123: { ...OWN, 'api/src/index.ts': 'a3' } }
    const again = await run('split-off', { known: { trees: newer, refs: first.refs, commits } })
    expect(again.outputs.branch, again.said).toBe('ours')
    expect(writes(again.asked).at(-1)).toBe('PATCH /git/refs/heads/backend-of/12')

    const theirs = { sha: 'cccccccccc', message: 'My own idea', parents: [] }
    const known = { trees, refs: { ...refs, 'backend-of/12': theirs.sha }, commits: [theirs] }
    const left = await run('split-off', { known })
    expect([left.outputs.branch, writes(left.asked)]).toEqual(['theirs', []])
  })

  it.each([
    ['only screens change', { ...BASE, 'web-grey/src/ask.tsx': 'w2' }, BASE, ''],
    ['main has changed the same file', OWN, { ...BASE, 'api/src/index.ts': 'a9' }, ''],
  ])('writes nothing when %s', async (_why, own, main, branch) => {
    const { outputs, asked } = await run('split-off', {
      known: { refs, trees: { ...trees, abcdef0123: own, [MAIN]: main } },
    })
    expect(outputs).toEqual({ main: MAIN, branch })
    expect(writes(asked)).toEqual([])
  })

  it.each([
    ['somebody with less runs it again', { again: 'ravi', known: { roles: { arjun: 'admin', ravi: 'write' } } }],
    ['the label is off', { labels: [] }],
    ['it comes from a fork', { from: 'stranger/anvaya' }],
  ] satisfies [string, Plan][])('writes nothing when %s', async (_why, plan: Plan) => {
    const { asked, outputs } = await run('split-off', { ...plan, known: { trees, refs, ...plan.known } })
    expect([writes(asked), outputs]).toEqual([[], { main: '', branch: '' }])
  })

  it('says it failed, without breaking the film, when GitHub refuses', async () => {
    const { code, outputs } = await run('split-off', { known: { trees, refs, fails: /POST \/git\/refs/ } })
    expect([code, outputs]).toEqual([0, { main: MAIN, branch: 'failed' }])
  })

  it('is told in the comment, with the link to the usual checks', async () => {
    const checks = [
      { name: 'verify', conclusion: 'success', html_url: `https://github.test/${REPOSITORY}/actions/runs/5/job/6` },
      { name: 'verify', conclusion: 'success', html_url: 'https://evil.test/' },
    ]
    const files = { 'result.json': JSON.stringify(result()) }
    const { code, said, now } = await run('tell', {
      ...{ files, env: { ...env, BRANCH: 'ours' } },
      known: { trees, refs, checks },
    })
    expect(code, said).toBe(0)
    const body = now.comments[0]?.body ?? ''
    expect(body).toMatch(/### The backend part[^]*backend-of\/12[^]*\/runs\/5\/job\/6\) passed/)
    expect(body).not.toContain('evil')
  })

  it('leaves the rest of the comment when it can’t be read', async () => {
    const files = { 'result.json': JSON.stringify(result()) }
    const known = { trees, refs, fails: /git\/trees/ }
    const { code, now } = await run('tell', { files, env, known })
    expect(code).toBe(1)
    expect(now.comments[0]?.body).toContain('played to the end')
  })
})

describe('the branch when the pull request is closed', () => {
  const closed = (known: object) => run('clear', { action: 'closed', known: { trees, refs, ...known } })
  const ours = async () => {
    const { refs: now, commits } = (await run('split-off', { known: { trees, refs } })).now
    return { refs: now, commits }
  }

  it('goes with it', async () => {
    const { code, said, now } = await closed(await ours())
    expect(code, said).toBe(0)
    expect(now.refs).toEqual(refs)
  })

  it('stays when somebody else has worked there', async () => {
    const theirs = { sha: 'cccccccccc', message: 'My own idea', parents: [] }
    const { now } = await closed({ refs: { ...refs, 'backend-of/12': theirs.sha }, commits: [theirs] })
    expect(now.refs).toHaveProperty(['backend-of/12'])
  })

  it('stays when somebody works there at that very moment', async () => {
    const mine = await ours()
    const theirs = { sha: 'cccccccccc', message: 'My own idea', parents: [mine.refs['backend-of/12'] ?? ''] }
    const meanwhile: GitHub = {
      ...github,
      begin(more) {
        const known = github.begin(more)
        known.openFrom.filter = () => {
          known.refs['backend-of/12'] = theirs.sha
          return []
        }
        return known
      },
    }
    const plan = { action: 'closed', known: { trees, ...mine, openFrom: [] } }
    const { code, now } = await runWith(meanwhile, await newFolder(), 'clear', plan)
    expect([code, now.refs['backend-of/12']]).toEqual([1, theirs.sha])
  })

  it('stays when a pull request of its own is open, because that would close with it', async () => {
    const { now } = await closed({ ...(await ours()), openFrom: ['backend-of/12'] })
    expect(now.refs).toHaveProperty(['backend-of/12'])
  })

  it('stays while the pull request is open again, and never goes for another one', async () => {
    const mine = await ours()
    const pull = { number: 12, state: 'open' }
    expect((await closed({ ...mine, pull })).now.refs).toHaveProperty(['backend-of/12'])
    const other = { ...mine.refs, 'backend-of/120': mine.refs['backend-of/12'] ?? '' }
    expect((await closed({ ...mine, refs: other })).now.refs).toHaveProperty(['backend-of/120'])
  })

  it('stays when GitHub can’t say, and the films still go', async () => {
    const assets = [{ id: 1, name: 'pr-12-run-70-1-grey-ask.gif', type: 'image/gif', bytes: 1 }]
    const { code, now } = await closed({ ...(await ours()), assets, fails: /GET \/pulls\?/ })
    expect([code, now.assets]).toEqual([1, []])
    expect(now.refs).toHaveProperty(['backend-of/12'])
  })
})
