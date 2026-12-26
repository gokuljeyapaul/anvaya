import { beforeAll, describe, expect, it } from 'vitest'
import { settings } from '../../scripts/integrate/ai/settings'
import { applies, inside, readWorkflow, stepsOf, textOf, words } from '../support/workflow'
import type { Asked, Settings } from '../support/workflow'

const FILE = 'integrate-with-ai.yml'

describe('the workflow that asks a model', () => {
  let workflow: Settings
  let text: string
  let jobs: [string, Settings][]
  const having = (word: string) => jobs.filter(([name]) => name.startsWith(word))
  const scripts = (job: Settings) =>
    stepsOf(job)
      .map((step) => words(step.run))
      .join('\n')
  const checkedOut = (job: Settings) =>
    stepsOf(job).flatMap((step) => (words(step.uses).startsWith('actions/checkout@') ? [inside(step.with)] : []))

  beforeAll(async () => {
    workflow = await readWorkflow(FILE)
    text = await textOf(FILE)
    jobs = Object.entries(inside(workflow.jobs)).map(([name, job]) => [name, inside(job)])
  })

  it('is started by the end of another or by hand on main, so a pull request can’t change it', () => {
    expect(Object.keys(inside(workflow.on))).toEqual(['workflow_run', 'workflow_dispatch'])
    expect(inside(workflow.on).workflow_run).toEqual({ workflows: ['integrate-it'], types: ['completed'] })
    const may = inside(inside(workflow.jobs).may)
    const asked: Asked = { event: 'workflow_dispatch', secret: () => '' }
    expect(applies(may.if, asked)).toBe(true)
    expect(applies(may.if, { ...asked, ref: 'refs/heads/design' })).toBe(false)
    expect(workflow.permissions).toEqual({})
  })

  it('has one job to ask, one to play and one to check for each round', () => {
    const rounds = Array.from({ length: settings.rounds }, (_, i) => String(i + 1))
    const names = rounds.flatMap((round) => [`ask-${round}`, `play-${round}`, `check-${round}`])
    expect(jobs.map(([name]) => name)).toEqual(['may', 'remark', ...names, 'publish'])
  })

  const MAIN = {
    ref: '${{ github.event.repository.default_branch }}',
    'persist-credentials': 'false',
    'sparse-checkout': 'scripts/integrate',
  }

  it('keeps the key where nothing of the pull request runs', () => {
    expect(text.match(/secrets\.\w+/g)).toEqual(Array(settings.rounds + 1).fill('secrets.OLLAMA_API_KEY'))
    expect(text).not.toContain('inherit')
    for (const [name, job] of jobs) {
      const hasKey = name.startsWith('ask-') || name === 'remark'
      expect(job.environment, name).toBe(hasKey ? 'staging' : undefined)
      expect(JSON.stringify(job).includes('secrets.'), name).toBe(hasKey)
      if (!hasKey) continue
      expect(job.permissions).toEqual({ contents: 'read' })
      expect(scripts(job).trim()).toBe(`node scripts/integrate/ai/${name === 'remark' ? 'remark' : 'ask'}.js`)
      // Main's own files, and nothing of the pull request on the disk.
      expect(checkedOut(job)).toEqual([MAIN])
    }
  })

  it('plays and checks without a key, a token, or a right to change anything', () => {
    for (const [name, job] of [...having('play-'), ...having('check-')]) {
      expect(job.permissions, name).toEqual({ contents: 'read' })
      expect(checkedOut(job).every((one) => one['persist-credentials'] === 'false')).toBe(true)
      // What this run keeps for later is kept for our main branch too.
      expect(JSON.stringify(job), name).not.toMatch(/GITHUB_TOKEN|github\.token|"cache"/)
      expect(scripts(job)).not.toMatch(/npm ci(?! --ignore-scripts)/)
    }
    for (const [, job] of having('play-')) expect(job.uses).toBe('./.github/workflows/play.yml')
  })

  it('asks who may, and publishes, with nothing but the scripts of main', () => {
    const rights = {
      may: { actions: 'read', contents: 'read', issues: 'read', 'pull-requests': 'read' },
      publish: { contents: 'write', 'pull-requests': 'write' },
    }
    for (const [name, permissions] of Object.entries(rights)) {
      const job = inside(inside(workflow.jobs)[name])
      expect(job.permissions).toEqual(permissions)
      expect(checkedOut(job)).toEqual([MAIN])
      expect(scripts(job).trim()).toMatch(/^node scripts\/integrate\/ai\/(?:begin|publish)\.js$/)
    }
  })

  it('never puts anything from GitHub into a script, waits its turn, and ends', () => {
    for (const [name, job] of jobs) {
      for (const step of stepsOf(job)) expect(words(step.run), name).not.toContain('${{')
      if (job.uses !== undefined) continue
      expect(Number(words(job['timeout-minutes'])), name).toBeGreaterThan(0)
      expect(Number(words(job['timeout-minutes'])), name).toBeLessThanOrEqual(20)
    }
    expect(text).not.toMatch(/head_branch|head_commit|\.title|\.body|\.login/)
    expect(inside(workflow.concurrency)).toEqual({ group: 'integrate-with-ai', 'cancel-in-progress': 'false' })
  })
})
