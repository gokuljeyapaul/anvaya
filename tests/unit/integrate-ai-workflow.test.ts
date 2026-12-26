import { beforeAll, describe, expect, it } from 'vitest'
import { settings } from '../../scripts/integrate/ai/settings'
import { inside, readWorkflow, stepsOf, textOf, words } from '../support/workflow'
import type { Settings } from '../support/workflow'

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

  it('is started only by the end of another, so a pull request can’t change it', () => {
    expect(Object.keys(inside(workflow.on))).toEqual(['workflow_run'])
    expect(workflow.permissions).toEqual({})
  })

  it('has one asking and one trying job for each round', () => {
    expect(having('ask-')).toHaveLength(settings.rounds)
    expect(having('try-')).toHaveLength(settings.rounds)
    expect(jobs.map(([name]) => name.replace(/-\d$/, '')).toSorted()).toEqual(
      [
        'may',
        ...Array<string>(settings.rounds).fill('ask'),
        ...Array<string>(settings.rounds).fill('try'),
        'publish',
      ].toSorted(),
    )
  })

  it('keeps the key where nothing of the pull request runs', () => {
    expect(text.match(/secrets\.\w+/g)).toEqual(Array(settings.rounds).fill('secrets.OLLAMA_API_KEY'))
    for (const [name, job] of jobs) {
      const hasKey = name.startsWith('ask-')
      expect(job.environment, name).toBe(hasKey ? 'integrate' : undefined)
      expect(JSON.stringify(job).includes('secrets.'), name).toBe(hasKey)
      if (!hasKey) continue
      expect(job.permissions).toEqual({ contents: 'read' })
      expect(scripts(job)).not.toMatch(/\b(?:npm|npx|yarn|bash|sh|source|eval)\b/)
      // Main's own files, and nothing of the pull request on the disk.
      expect(checkedOut(job)).toEqual([{ 'persist-credentials': 'false' }])
    }
  })

  it('tries it without a key and without a right to change anything', () => {
    for (const [, job] of having('try-')) {
      expect(job.permissions).toEqual({ contents: 'read' })
      expect(checkedOut(job).every((one) => one['persist-credentials'] === 'false')).toBe(true)
      expect(scripts(job)).not.toContain('git push')
      expect(JSON.stringify(job)).not.toMatch(/GITHUB_TOKEN|github\.token|"cache"/)
    }
  })

  it('publishes without the key, and without running or writing down anything of the pull request', () => {
    const [[, job = {}] = []] = having('publish')
    expect(job.permissions).toEqual({ contents: 'write', 'pull-requests': 'write' })
    expect(checkedOut(job)).toEqual([{ 'persist-credentials': 'false' }])
    expect(scripts(job)).not.toMatch(/\b(?:npm|npx)\b/)
  })

  it('never writes anything into a script, waits its turn, and ends', () => {
    for (const [name, job] of jobs) {
      for (const step of stepsOf(job)) {
        expect(words(step.run), name).not.toContain('${{')
        if (step.uses !== undefined) expect(words(step.uses)).toMatch(/^actions\/[\w-]+@[0-9a-f]{40}\b/)
      }
      expect(Number(words(job['timeout-minutes']))).toBeGreaterThan(0)
      expect(Number(words(job['timeout-minutes']))).toBeLessThanOrEqual(30)
    }
    expect(inside(workflow.concurrency)).toEqual({ group: 'integrate-with-ai', 'cancel-in-progress': 'false' })
  })
})
