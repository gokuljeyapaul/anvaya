import { beforeAll, describe, expect, it } from 'vitest'
import { REPOSITORY, standInGitHub } from '../support/github-api'
import { runWith } from '../support/integrate-run'
import type { GitHub, Plan } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let github: GitHub
beforeAll(async () => void (github = await standInGitHub()))
const run = async (script: string, plan: Plan) => runWith(github, await newFolder(), script, plan)
const roles = { arjun: 'admin', ravi: 'write' }

// Each of these fails for as long as the hole it shows is there.
describe('attacks on who may', () => {
  it('the label that was taken off meanwhile doesn’t count any more', async () => {
    const head = { sha: 'abcdef0123', repo: { full_name: REPOSITORY } }
    const pull = { number: 12, state: 'open', user: { login: 'arjun' }, labels: [], head }
    // What GitHub told the run is from before, as when it waited, or when it is run again weeks later.
    const { outputs } = await run('may', { known: { roles, pull } })
    expect(outputs).toEqual({ may: 'no' })
  })

  it('somebody with less can’t run only the failed jobs again, where nobody is asked', async () => {
    const { now } = await run('draft', { again: 'ravi', known: { roles, isDraft: false } })
    expect(now.isDraft, 'nobody asked who ravi is').toBe(false)
  })
})
