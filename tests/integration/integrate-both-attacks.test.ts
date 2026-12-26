import { beforeAll, describe, expect, it } from 'vitest'
import { REPOSITORY, standInGitHub } from '../support/github-api'
import { result } from '../support/integrate'
import { runWith } from '../support/integrate-run'
import type { GitHub, Plan } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

/** Attacks on the job that writes the branch of the backend, and on what is said of `verify`. */
const newFolder = temporaryFolders()
let github: GitHub
beforeAll(async () => void (github = await standInGitHub()))
const run = async (script: string, plan: Plan = {}, on = github) => runWith(on, await newFolder(), script, plan)

const MAIN = 'aaaaaaaaaa'
const BASE = { 'api/src/index.ts': 'a1' }
const trees = { [MAIN]: BASE, bbbbbbbbbb: BASE, abcdef0123: { 'api/src/index.ts': 'a2' } }
const refs = { main: MAIN }
const pushed = { after: 'abcdef0123', actor: { login: 'arjun' } }
const BRANCH = 'backend-of/12'

describe('an owner’s work in the branch of the backend', () => {
  it('stays when they changed our commit and kept its words', async () => {
    const { commits } = (await run('split-off', { known: { trees, refs } })).now
    // As `git commit --amend --no-edit` does.
    const theirs = {
      ...{ sha: 'cccccccccc', message: commits[0]?.message ?? '', parents: [MAIN], tree: { sha: 'their-tree' } },
      committer: { name: 'Meera', email: 'meera@example.com' },
    }
    const pushes = [{ after: theirs.sha, actor: { login: 'meera' } }, pushed]
    const known = { trees, pushes, refs: { ...refs, [BRANCH]: theirs.sha }, commits: [...commits, theirs] }
    const { outputs, now } = await run('split-off', { known })
    expect([outputs.branch, now.refs[BRANCH]]).toEqual(['theirs', theirs.sha])
  })

  it('stays when they push while ours is being made', async () => {
    const first = (await run('split-off', { known: { trees, refs } })).now
    const theirs = { sha: 'cccccccccc', message: 'My own idea', parents: [] }
    const meanwhile: GitHub = {
      ...github,
      begin(more) {
        const known = github.begin(more)
        const commits = [...known.commits]
        commits.push = (...some) => {
          known.refs[BRANCH] = theirs.sha
          return Array.prototype.push.apply(commits, [theirs, ...some])
        }
        known.commits = commits
        return known
      },
    }
    // With something new to write.
    const newer = { ...trees, abcdef0123: { 'api/src/index.ts': 'a3' } }
    const known = { trees: newer, refs: first.refs, commits: first.commits }
    const { now, outputs } = await run('split-off', { known }, meanwhile)
    expect([outputs.branch, now.refs[BRANCH]]).toEqual(['failed', theirs.sha])
  })
})

describe('what is said of `verify`', () => {
  const url = (n: number) => `https://github.test/${REPOSITORY}/actions/runs/${String(n)}/job/6`
  const ran = (n: number, conclusion: string | null) => ({ name: 'verify', conclusion, html_url: url(n) })
  const says = async (known: Plan['known']) => {
    const files = { 'result.json': JSON.stringify(result()) }
    const env = { DESIGNS: 'grey', DRAFT: 'was', FILMS: 'yes', MAY: 'yes', MAIN, BRANCH: 'ours' }
    const { now } = await run('tell', { files, env, known: { trees, refs, ...known } })
    return now.comments[0]?.body ?? ''
  }

  it.each([
    ['failed later', [ran(5, 'success'), ran(9, 'failure')]],
    ['runs once more', [ran(5, 'success'), ran(9, null)]],
  ])('it hasn’t passed when another one for the same commit %s', async (_what, checks) => {
    expect(await says({ checks })).not.toMatch(/\) passed for this commit/)
  })

  it('it isn’t said that it never ran when GitHub didn’t answer', async () => {
    expect(await says({ fails: /check-runs/ })).not.toContain('hasn’t run')
  })
})
