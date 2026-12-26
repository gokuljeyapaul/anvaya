import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it } from 'vitest'
import { STEP } from '../../scripts/integrate/ai/turns'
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

  it('reads what came of the film before it asks to connect anything, and remarks without that', () => {
    const { may, remark, 'ask-1': ask } = Object.fromEntries(jobs)
    const [, film = {}, begin = {}] = stepsOf(may ?? {})
    expect(film.if).toBe("github.event_name == 'workflow_run'")
    expect(film['continue-on-error']).toBe('true')
    expect(inside(film.with)).toEqual({
      name: 'film',
      path: '${{ runner.temp }}/work/film',
      'run-id': '${{ github.event.workflow_run.id }}',
      'github-token': '${{ github.token }}',
    })
    expect(inside(begin.env).WORK).toBe('${{ runner.temp }}/work')
    expect(ask?.if).toBe("needs.may.outputs.connect == 'yes'")
    expect(remark?.if).toBe("needs.may.outputs.backend == 'yes'")
  })

  it('keeps the key where nothing of the pull request runs', () => {
    // Two keys for two places that have models, side by side, and never the one that the app itself uses.
    const keys = ['secrets.TOKEN_FACTORY_KEY', 'secrets.OLLAMA_API_KEY']
    expect(text.match(/secrets\.\w+/g)).toEqual(
      Array(settings.rounds + 1)
        .fill(keys)
        .flat(),
    )
    expect(text).not.toContain('inherit')
    for (const [name, job] of jobs) {
      const hasKey = name.startsWith('ask-') || name === 'remark'
      expect(job.environment, name).toBe(hasKey ? 'staging' : undefined)
      expect(JSON.stringify(job).includes('secrets.'), name).toBe(hasKey)
      if (!hasKey) continue
      expect(Object.values(inside(job.permissions)).every((right) => right === 'read')).toBe(true)
      const script = name === 'remark' ? 'remark' : 'ask'
      expect(scripts(job).split('\n').filter(Boolean)).toEqual([
        'node scripts/integrate/ai/still.js',
        `node scripts/integrate/ai/${script}.js`,
      ])
      // Main's own files, and nothing of the pull request on the disk.
      expect(checkedOut(job)).toEqual([MAIN])
    }
  })

  it('asks once more in each job with the key, in a step without it, and does nothing else without a yes', () => {
    for (const [name, job] of [...having('ask-'), ...having('remark')]) {
      const [checkout, still = {}, ...others] = stepsOf(job)
      expect(words(checkout?.uses)).toMatch(/^actions\/checkout@/)
      expect(still.id, name).toBe('still')
      expect(inside(still.env)).toEqual({
        NUMBER: '${{ needs.may.outputs.number }}',
        HEAD: '${{ needs.may.outputs.head }}',
        GITHUB_TOKEN: '${{ github.token }}',
      })
      // What it is called is how the turns of a day are counted.
      const asking = others.filter((step) => JSON.stringify(step).includes('secrets.'))
      expect(asking.map((step) => step.name)).toEqual([STEP])
      expect(JSON.stringify(asking)).not.toMatch(/GITHUB_TOKEN|github\.token/)
      // What was paid comes from GitHub in this same job, and from no job that ran a pull request.
      expect(asking.map((step) => inside(step.env).SPENT)).toEqual(['${{ steps.still.outputs.spent }}'])
      expect(inside(job.permissions).checks, name).toBe('read')
      for (const step of others) {
        const isKeeping = words(step.uses).startsWith('actions/upload-artifact@')
        const needs = isKeeping ? /^steps\.(?:ask|read)\.outputs\./ : /^steps\.still\.outputs\.go == 'yes'/
        expect(words(step.if), name).toMatch(needs)
      }
    }
  })

  it('keeps no cache, because the deploy with the live keys would read one of main', () => {
    expect(workflow['cache-mode']).toBe('none')
    for (const [name, job] of jobs) {
      expect(job['cache-mode'], name).toBeUndefined()
      for (const { uses, with: how } of stepsOf(job)) {
        if (words(uses).includes('setup-node')) expect(inside(how)['package-manager-cache']).toBe('false')
      }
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
      publish: { actions: 'read', checks: 'read', contents: 'write', issues: 'read', 'pull-requests': 'write' },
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
  })

  it('runs only scripts that say in our own words what they fell over', async () => {
    const names = new Set([...text.matchAll(/scripts\/integrate\/ai\/([\w-]+\.js)/g)].map(([, name = '']) => name))
    expect(names.size).toBeGreaterThan(5)
    for (const name of names) {
      const script = await readFile(new URL(`../../scripts/integrate/ai/${name}`, import.meta.url), 'utf8')
      // First, so that it is there before anything else can fall over.
      expect(script.split('\n')[0], name).toBe("import './falls.js'")
    }
  })

  it('lets those with the key wait for one another, and nobody else take or lose a place', () => {
    // On the whole workflow, every push to any pull request would take a place, and throw out who waits.
    expect(workflow.concurrency).toBeUndefined()
    for (const [name, job] of jobs) {
      const hasKey = name.startsWith('ask-') || name === 'remark'
      const queue = { group: 'ask-a-model', queue: 'max', 'cancel-in-progress': 'false' }
      expect(job.concurrency, name).toEqual(hasKey ? queue : undefined)
      if (hasKey) expect(words(job.if)).toMatch(/== 'yes'/)
    }
  })
})
