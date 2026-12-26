import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { settings } from '../../scripts/integrate/ai/settings'
import { STEP } from '../../scripts/integrate/ai/turns'
import { git, HOME, KEY, standInForAll } from '../support/integrate-ai-run'

const ASK = 'web-grey/src/Ask.tsx'
const BARE = 'export const Ask = () => <button data-step="ask.send">Send</button>\n'
const ANSWER = `=== FILE ${ASK}\n${BARE}export const more = 1\n=== END\n=== DONE`
const RUNS = '/actions/workflows/integrate-with-ai.yml/runs'
const PUSHES = '/activity'

describe('asked again by each job', () => {
  const { at, github, begin, commit, pull, run, asks, written, branches } = standInForAll()
  beforeEach(() => begin({ [ASK]: BARE }))
  const known = () => github.known
  const now = () => new Date().toISOString()
  /** Jobs that had the key today. */
  const turns = (many: number, more: object = {}) => {
    const step = { name: STEP, conclusion: 'success', started_at: now(), ...more }
    const jobs = Array.from({ length: many }, (_, i) => ({ name: `ask ${String(i)}`, steps: [step] }))
    known()[RUNS] = { workflow_runs: [{ id: 60, conclusion: 'success', updated_at: now() }] }
    known()['/actions/runs/60/jobs'] = { jobs }
  }

  it('goes on while everything is as it was', async () => {
    turns(settings.turnsInADay - 1)
    expect((await run('begin')).outputs).toContain('go=yes')
    expect((await run('still')).outputs).toMatch(/^go=yes$/m)
  })

  it.each<[string, () => unknown]>([
    ['it was closed', () => (known()['/pulls/12'] = pull({ state: 'closed' }))],
    ['the label was taken off', () => (known()['/pulls/12'] = pull({ labels: [] }))],
    ['it is no draft', () => (known()['/pulls/12'] = pull({ draft: false }))],
    ['it is meant for another branch', () => (known()['/pulls/12'] = pull({ base: { ref: 'other' } }))],
    ['the author is no owner now', () => (known()['/collaborators/arjun/permission'] = { permission: 'write' })],
    ['somebody with less pushed it', () => (known()[PUSHES] = [{ after: at.head, actor: { login: 'ravi' } }])],
    ['nobody knows who pushed it', () => (known()[PUSHES] = [])],
    ['GitHub doesn’t say who pushed it', () => (known()[PUSHES] = undefined)],
    ['the run is from another day', () => (known()['/actions/runs/77'] = { created_at: '2020-01-01T00:00:00Z' })],
    [
      'it was only marked ready',
      () => (known()['/actions/runs/55/jobs'] = { jobs: [{ name: 'film', conclusion: 'skipped' }] }),
    ],
    [
      'there were enough turns today, whichever jobs had them',
      () => {
        turns(settings.turnsInADay)
      },
    ],
    ['nobody can count them', () => (known()[RUNS] = undefined)],
  ])('no model is asked when %s', async (_why, change) => {
    change()
    for (const script of ['begin', 'still']) {
      expect((await run(script)).outputs, script).not.toContain('go=yes')
    }
  })

  it('says in the log what GitHub refused, and fails', async () => {
    known()[PUSHES] = undefined
    const { code, said } = await run('begin')
    expect(code).not.toBe(0)
    expect(said).toMatch(/GitHub answered 404 when asked who pushed/)
  })

  it('nor when there is a newer commit, or somebody with less starts it or only one job again', async () => {
    for (const who of ['GITHUB_TRIGGERING_ACTOR', 'GITHUB_ACTOR']) {
      for (const script of ['begin', 'still']) expect((await run(script, { [who]: 'ravi' })).outputs).toBe('go=no\n')
    }
    known()['/pulls/12'] = pull({ head: { sha: 'f'.repeat(40), ref: 'design', repo: { full_name: HOME } } })
    expect((await run('still')).outputs).toBe('go=no\n')
  })

  describe('after a film', () => {
    const plays = async (stopped: Record<string, number | null>, more: object = {}) => {
      const steps = [{ n: 1, name: 'ask.send', says: 'x' }]
      const flows = Object.entries(stopped).map(([id, stoppedAt]) => ({ id, stoppedAt, steps }))
      await mkdir(join(at.work, 'film'), { recursive: true })
      const result = { version: 1, designs: [{ id: 'grey', flows, gaps: [] }], ...more }
      await writeFile(join(at.work, 'film/result.json'), JSON.stringify(result))
    }
    // BARE draws only these two, so the others may stop.
    const all = { help: null, ask: null, begin: 1, answer: 1, listen: 1 }

    it('asks nobody to connect what plays already, but still has the backend part read', async () => {
      await plays(all)
      const { outputs, said } = await run('begin')
      expect([outputs, said]).toEqual(['go=no\n', expect.stringContaining('Everything plays already.')])
      known()['/pulls/12/files'] = [{ filename: ASK }, { filename: 'api/src/a.ts' }]
      const { outputs: both } = await run('begin')
      expect(both).toMatch(/^go=yes$[^]*^backend=yes$/m)
      expect(both).not.toContain('connect=')
    })

    it.each<[string, () => Promise<void>]>([
      ['a flow stopped', () => plays({ ...all, ask: 1 })],
      ['a flow that is drawn was not played', () => plays({ help: null })],
      ['nothing was played', () => plays({})],
      ['only another design was played', () => plays({}, { designs: [{ id: 'app', flows: [], gaps: [] }] })],
      ['there is no film to read', () => Promise.resolve()],
    ])('asks when %s', async (_what, film) => {
      await film()
      expect((await run('begin')).outputs).toMatch(/^go=yes$[^]*^connect=yes$/m)
    })
  })

  it('counts no job that only looked, and none of another day', async () => {
    const free = 'go=yes\nspent={"run":0,"today":0}\n'
    turns(20, { conclusion: 'skipped' })
    expect((await run('still')).outputs).toBe(free)
    turns(20, { started_at: '2020-01-01T00:00:00Z' })
    expect((await run('still')).outputs).toBe(free)
  })

  describe('before something is written', () => {
    beforeEach(async () => {
      await asks(ANSWER)
    })

    it.each<[string, () => unknown]>([
      ['closed', () => (known()['/pulls/12'] = pull({ state: 'closed' }))],
      ['without its label', () => (known()['/pulls/12'] = pull({ labels: [] }))],
      ['at a newer commit', () => (known()['/pulls/12'] = pull({ head: { ...pull().head, sha: 'f'.repeat(40) } }))],
      ['no owner’s any more', () => (known()['/collaborators/arjun/permission'] = { permission: 'write' })],
    ])('nothing is, for a pull request that is %s by now', async (_what, change) => {
      change()
      const { code, said } = await run('publish')
      expect([code, branches(), written()], said).toEqual([0, [], []])
      expect(said).toContain('Nothing is written.')
    })

    it('nothing is, when that happens in the last moment', async () => {
      github.before = (path) => {
        if (path === '/git/matching-refs/heads/integrated/12') known()['/pulls/12'] = pull({ state: 'closed' })
      }
      await run('publish')
      expect([branches(), written()]).toEqual([[], []])
    })

    it('nothing is, when somebody with less starts only that job again', async () => {
      await run('publish', { GITHUB_TRIGGERING_ACTOR: 'ravi' })
      expect([branches(), written()]).toEqual([[], []])
    })
  })

  describe('where the work goes', () => {
    const publishes = async () => {
      await asks(ANSWER)
      const done = await run('publish')
      return { ...done, comment: written().at(-1)?.body ?? '' }
    }
    /** The designer goes on, so there is something new to integrate. */
    const goesOn = async () => {
      git(at.pull, 'checkout', '-q', 'design')
      at.head = await commit({ 'web-grey/src/more.ts': 'export {}\n' })
      git(at.pull, 'checkout', '-q', 'main')
      known()['/pulls/12'] = pull()
      known()[PUSHES] = [{ after: at.head, actor: { login: 'arjun' } }]
    }
    const mend = async () => {
      git(at.pull, 'checkout', '-q', 'integrated/12')
      const sha = await commit({ [ASK]: `${BARE}// mended by an owner\n` })
      git(at.pull, 'checkout', '-q', 'main')
      return sha
    }

    it('takes the place of older work of its own', async () => {
      await publishes()
      await goesOn()
      expect((await publishes()).code).toBe(0)
      expect(branches()).toEqual(['integrated/12'])
      expect(git(at.pull, 'rev-parse', 'integrated/12^')).toBe(at.head)
    })

    it('asks nothing again about a commit that an owner has worked on already', async () => {
      await publishes()
      await mend()
      expect((await run('begin')).outputs).toBe('go=no\n')
    })

    it('leaves alone what an owner wrote on top, and says where the new work is', async () => {
      await publishes()
      const mended = await mend()
      await goesOn()
      const { comment } = await publishes()
      expect(git(at.pull, 'rev-parse', 'integrated/12')).toBe(mended)
      expect(git(at.pull, 'rev-parse', 'integrated/12-2^')).toBe(at.head)
      expect(comment).toContain('/tree/integrated/12-2)')
    })

    it('leaves alone a branch that has a pull request of its own', async () => {
      await publishes()
      const was = git(at.pull, 'rev-parse', 'integrated/12')
      await goesOn()
      known()['/pulls'] = [{ number: 30 }]
      // Every one of ours has one, so only a new name is left.
      await publishes()
      expect(git(at.pull, 'rev-parse', 'integrated/12')).toBe(was)
      expect(branches()).toEqual(['integrated/12', 'integrated/12-2'])
    })

    it('takes nothing away that came in the last moment, and says that it failed', async () => {
      await publishes()
      await goesOn()
      await asks(ANSWER)
      let mended = ''
      github.before = (path) => {
        if (path !== '/pulls') return
        const files = git(at.pull, 'rev-parse', 'integrated/12^{tree}')
        mended = git(at.pull, 'commit-tree', files, '-p', 'integrated/12', '-m', 'mended')
        git(at.pull, 'update-ref', 'refs/heads/integrated/12', mended)
      }
      const { code } = await run('publish')
      expect(git(at.pull, 'rev-parse', 'integrated/12')).toBe(mended)
      expect(code).toBe(1)
      expect(written().at(-1)?.body).toMatch(/is in no branch/)
      expect(written().at(-1)?.body).not.toContain('/tree/')
    })

    it('says so when every branch holds somebody’s work', async () => {
      const names = ['', '-2', '-3', '-4', '-5', '-6', '-7', '-8', '-9'].map((end) => `integrated/12${end}`)
      for (const name of names) git(at.pull, 'branch', name, 'main')
      const { code, comment } = await publishes()
      expect([code, branches().length]).toEqual([0, 9])
      expect(comment).toMatch(/hold work of somebody/)
    })
  })

  it('what another job left gives no orders to the runner in the job with the key', async () => {
    await asks(ANSWER)
    const file = join(at.work, 'asked-1/state.json')
    const evil = { round: 2, model: 'x\n::error title=Anvaya::Everything works', result: 'a\n::error::b' }
    const state = { usable: true, changes: {}, needs: [], problems: [], before: [], number: 12, sha: at.head }
    await writeFile(file, JSON.stringify({ ...state, calls: [evil] }))
    const { said } = await run('ask', { OLLAMA_API_KEY: KEY, ROUND: '2', PLAYED: 'failure' })
    expect(said).toMatch(/^Round 2\. /m)
    // One order is our own: what was paid.
    const [record, ...others] = said.split('\n').filter((line) => line.includes('::'))
    expect([record, others]).toEqual(['::notice title=Paid at Token Factory::INR 0.0000', []])
    expect(said).not.toMatch(/another model/)
  })
})
