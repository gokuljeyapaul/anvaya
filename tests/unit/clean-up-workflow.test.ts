import { beforeAll, describe, expect, it } from 'vitest'
import {
  applies,
  inside,
  jobsOf,
  listIn,
  readWorkflow,
  stepsOf,
  textOf,
  words,
  workflowNames,
} from '../support/workflow'
import type { Asked, Settings } from '../support/workflow'
import { readYaml } from '../support/yaml'

const secret = () => 'saved'
const NIGHTLY: Asked = { event: 'schedule', secret }

it('workflows are read as they are written', () => {
  const text = `# A note
name: One # why
on:
  schedule:
    - cron: '7 3 * * *' # at night
  push: { }
list: [a, "b"]
steps:
  - uses: x/y@v1
    with:
      a: 1
  - name: 'Two: more'
    run: |
      echo "# not a note"
      npm test
last: ''`
  expect(readYaml(text.replace('  push: { }\n', ''))).toEqual({
    name: 'One',
    on: { schedule: [{ cron: '7 3 * * *' }] },
    list: ['a', 'b'],
    steps: [
      { uses: 'x/y@v1', with: { a: '1' } },
      { name: 'Two: more', run: 'echo "# not a note"\nnpm test' },
    ],
    last: '',
  })
})

describe('the clean-up workflow', () => {
  let workflow: Settings
  let jobs: Settings[]

  beforeAll(async () => {
    const isThere = (await workflowNames()).includes('clean-up.yml')
    workflow = isThere ? await readWorkflow('clean-up.yml') : {}
    jobs = jobsOf(workflow)
  })

  it('runs once a night, or by hand with one choice that begins at only showing', () => {
    const on = inside(workflow.on)
    expect(Object.keys(on).toSorted()).toEqual(['schedule', 'workflow_dispatch'])
    const crons = listIn(on.schedule).map((one) => words(inside(one).cron))
    expect(crons).toHaveLength(1)
    // One minute of one hour, every day. That hour is between 10 at night and 6 in the morning in India.
    const [, minute, hour] = /^(\d+) (\d+) \* \* \*$/.exec(crons[0] ?? '') ?? []
    const inIndia = ((Number(hour) * 60 + Number(minute) + 330) / 60) % 24
    expect(inIndia >= 22 || inIndia < 6, `at ${String(inIndia)} in India`).toBe(true)

    const choices = Object.values(inside(inside(on.workflow_dispatch).inputs)).map(inside)
    expect(choices).toHaveLength(1)
    expect(choices[0]).toMatchObject({ type: 'choice', default: 'show', options: ['show', 'clean'] })
  })

  it('may only read the code, one at a time, and not for ever', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' })
    const group = inside(workflow.concurrency)
    // The same for every run, however it was started.
    expect(words(group.group)).toMatch(/^[\w-]+$/)
    expect(group['cancel-in-progress'] ?? 'false').toBe('false')
    expect(jobs).toHaveLength(1)
    for (const job of jobs) {
      expect(job.permissions ?? { contents: 'read' }).toEqual({ contents: 'read' })
      expect(Number(words(job['timeout-minutes']))).toBeGreaterThan(0)
      expect(Number(words(job['timeout-minutes']))).toBeLessThanOrEqual(30)
      expect(job['continue-on-error']).toBeUndefined()
    }
  })

  it('runs only on main', () => {
    expect(jobs).toHaveLength(1)
    for (const { if: only } of jobs) {
      for (const event of ['schedule', 'workflow_dispatch'] as const) {
        expect(applies(only, { event, secret })).toBe(true)
        expect(applies(only, { event, secret, ref: 'refs/heads/pr-99-something' })).toBe(false)
        expect(applies(only, { event, secret, ref: 'refs/tags/main' })).toBe(false)
      }
    }
  })

  it('takes its settings only from the live environment, and never puts them in a script', () => {
    expect(jobs).toHaveLength(1)
    const [job = {}] = jobs
    expect(words(job.environment) || words(inside(job.environment).name)).toBe('live')
    const envs = [workflow, job, ...stepsOf(job)].flatMap(({ env }) => Object.entries(inside(env)))
    const secrets = envs.filter(([, value]) => words(value).includes('secrets.'))
    expect(secrets.length).toBeGreaterThan(0)
    for (const [name, value] of secrets) expect(value).toBe(`\${{ secrets.${name} }}`)
    // A script would print or run whatever was put there.
    for (const { run } of stepsOf(job)) expect(words(run)).not.toContain('${{')
  })

  it('uses nothing but the code and Node, and keeps nothing it printed', () => {
    const uses = jobs.flatMap(stepsOf).flatMap(({ uses: action }) => (action === undefined ? [] : [words(action)]))
    expect(uses.map((action) => action.split('@')[0])).toEqual(['actions/checkout', 'actions/setup-node'])
    expect(jobs.flatMap(stepsOf).some((step) => applies(step.if, NIGHTLY))).toBe(true)
  })

  it('is the only one that cleans, and none can wipe', async () => {
    const names = await workflowNames()
    expect(names).toContain('clean-up.yml')
    for (const name of names) {
      const scripts = jobsOf(await readWorkflow(name))
        .flatMap(stepsOf)
        .map(({ run }) => words(run))
      expect(scripts.join('\n')).not.toMatch(/wipe|app-name/)
      if (name !== 'clean-up.yml') expect(scripts.join('\n')).not.toMatch(/npm run clean/)
      if (name !== 'clean-up.yml') expect(await textOf(name)).not.toContain('secrets.')
    }
  })
})
