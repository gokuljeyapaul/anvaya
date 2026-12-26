import { beforeAll, describe, expect, it } from 'vitest'
import { markerOf } from '../../scripts/integrate/issues.js'
import { byUs, REPOSITORY, standInGitHub } from '../support/github-api'
import { result } from '../support/integrate'
import { runWith } from '../support/integrate-run'
import type { GitHub, Plan } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let github: GitHub
beforeAll(async () => void (github = await standInGitHub()))
const run = async (script: string, plan: Plan) => runWith(github, await newFolder(), script, plan)
const roles = { arjun: 'admin', ravi: 'write' }
const head = { sha: 'abcdef0123', ref: 'x', repo: { full_name: REPOSITORY } }
const pull = { number: 12, state: 'open', user: { login: 'arjun' }, labels: [{ name: 'integrate-it' }], head }
const pushedBy = (login: string | null, after = 'abcdef0123') => [{ after, actor: login === null ? null : { login } }]
const labeled = { action: 'labeled', label: 'integrate-it' }

// Each of these was a hole once.
describe('attacks on who may', () => {
  it('the label that was taken off meanwhile doesn’t count any more', async () => {
    // What GitHub told the run is from before, as when it waited, or when it is run again weeks later.
    const { outputs } = await run('may', { known: { roles, pull: { ...pull, labels: [] } } })
    expect(outputs).toEqual({ may: 'no' })
  })

  it('an owner who only puts the label on doesn’t start what somebody else pushed', async () => {
    const { outputs } = await run('may', { ...labeled, known: { roles, pushes: pushedBy('ravi') } })
    expect(outputs).toMatchObject({ may: 'write', number: '12' })
    for (const pushes of [pushedBy('stranger'), pushedBy('dependabot[bot]')]) {
      expect((await run('may', { ...labeled, known: { roles, pushes } })).outputs).toEqual({ may: 'no' })
    }
  })

  it.each([
    ['names nobody', pushedBy(null)],
    ['knows only another commit', pushedBy('arjun', '0000000000')],
    ['knows nothing', []],
  ])('nothing starts when GitHub %s for the newest commit, and that is said', async (_why, pushes) => {
    const { outputs } = await run('may', { ...labeled, known: { roles, pushes } })
    expect(outputs).toMatchObject({ may: 'write', number: '12' })
  })

  it('an owner hears the true reason when GitHub refuses to say who pushed, and the run is no success', async () => {
    const known = { roles, pull, fails: /activity/ }
    expect((await run('may', { ...labeled, known })).outputs).toMatchObject({ may: 'write', number: '12' })
    const { code, now } = await run('tell', { ...labeled, known, env: { MAY: 'write' } })
    expect(now.comments[0]?.body).toMatch(/GitHub didn’t say who pushed/)
    expect(now.comments[0]?.body).not.toMatch(/Only owners/)
    expect(code).toBe(1)
  })

  it('goes by the newest commit and whoever pushed that, not by an old message', async () => {
    const newer = { ...pull, head: { ...head, sha: 'fedcba9876' } }
    const by = (login: string) => ({ roles, pull: newer, pushes: pushedBy(login, 'fedcba9876') })
    expect((await run('may', { known: by('ravi') })).outputs).toMatchObject({ may: 'write', number: '12' })
    expect((await run('may', { known: by('arjun') })).outputs).toMatchObject({ may: 'yes', commit: 'fedcba9876' })
  })
})

describe('attacks on running a part again', () => {
  const files = { 'grey-ask.gif': 'GIF89a', 'result.json': JSON.stringify(result()) }
  const env = { DESIGNS: 'grey', DRAFT: 'was', FILMS: 'yes', MAY: 'yes' }
  const writes = (asked: string[]) => asked.filter((one) => !one.startsWith('GET '))

  it.each([
    ['somebody with less presses it', { again: 'ravi', known: { roles } }],
    ['the label is off', { known: { roles, pull: { ...pull, labels: [] } } }],
    ['it is closed', { known: { roles, pull: { ...pull, state: 'closed' } } }],
    ['GitHub can’t say', { known: { roles, fails: /pulls/ } }],
  ] satisfies [string, Plan][])('no job does anything when %s', async (_why, plan) => {
    const draft = await run('draft', { ...plan, known: { ...plan.known, isDraft: false } })
    expect([draft.now.isDraft, draft.outputs]).toEqual([false, { draft: 'no' }])
    for (const script of ['keep', 'tell']) {
      expect(writes((await run(script, { ...plan, files, env })).asked), script).toEqual([])
    }
  })

  it('what is about an older commit is neither kept nor told', async () => {
    const newer = { ...pull, head: { ...head, sha: 'fedcba9876' } }
    const known = { roles, pull: newer, pushes: pushedBy('arjun', 'fedcba9876') }
    for (const script of ['keep', 'tell']) {
      expect(writes((await run(script, { files, env, known })).asked), script).toEqual([])
    }
  })

  it('clears nothing of a pull request that is open again', async () => {
    const assets = [{ id: 1, name: 'pr-12-run-70-1-grey-ask.gif', type: 'image/gif', bytes: 1 }]
    const { now } = await run('clear', { action: 'closed', known: { assets, pull } })
    expect(now.assets).toHaveLength(1)
  })
})

describe('attacks on what is written', () => {
  const gap = (n: number) => ({ kind: 'marked', words: `Something new ${'x'.repeat(n)}`, flow: 'ask', step: 2 })
  const env = { DESIGNS: 'grey', DRAFT: 'was', FILMS: 'yes', MAY: 'yes' }
  const tells = (gaps: object[], more: Plan = {}) =>
    run('tell', { files: { 'result.json': JSON.stringify(result({ gaps })) }, env, ...more })

  it('an older run never writes over what a newer one said', async () => {
    const { comments } = (await tells([], { env: { ...env, GITHUB_RUN_ID: '90' } })).now
    const { now } = await tells([gap(1)], { known: { comments: structuredClone(comments) } })
    expect(now.comments).toEqual(comments)
    expect(now.issues).toEqual([])
    const after = await tells([], { env: { ...env, GITHUB_RUN_ID: '100' }, known: { comments } })
    expect(after.now.comments[0]?.body).toContain('/runs/100')
  })

  it('two films at once don’t leave two issues for one gap', async () => {
    const theirs = byUs(40, markerOf(gap(1)), { labels: ['needs-backend'] })
    // The other one's appears just after we have looked.
    const { now } = await tells([gap(1)], { known: { meanwhile: [theirs] } })
    expect(now.issues.filter(({ state }) => state === 'open').map(({ number }) => number)).toEqual([40])
    expect(now.issues.filter(({ body }) => body.includes(markerOf(gap(1))))).toHaveLength(1)
    expect(now.comments[0]?.body).toContain('#40')
  })

  it('opens no more than ten in a day, however many pushes there are', async () => {
    const day = 24 * 60 * 60_000
    const eight = (ago: number) =>
      [20, 21, 22, 23, 24, 25, 26, 27].map((n) =>
        byUs(n, markerOf(gap(n)), { created_at: new Date(Date.now() - ago).toISOString() }),
      )
    const gaps = [1, 2, 3, 4].map(gap)
    expect((await tells(gaps, { known: { issues: eight(day / 2) } })).now.issues).toHaveLength(10)
    expect((await tells(gaps, { known: { issues: eight(day * 1.1) } })).now.issues).toHaveLength(12)
  })

  it('an issue that owners closed stays closed, also without its label', async () => {
    const issue = byUs(41, markerOf(gap(1)), { state: 'closed', labels: [] })
    const { now } = await tells([gap(1)], { known: { issues: [structuredClone(issue)] } })
    expect(now.issues).toEqual([issue])
  })
})
