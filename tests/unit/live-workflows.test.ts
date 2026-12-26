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
import type { Settings } from '../support/workflow'
import { readYaml } from '../support/yaml'

const secret = () => 'saved'
const variable = () => 'on'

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

/** The ones that may touch what is live. */
const LIVE = ['clean-up.yml', 'deploy.yml', 'set-up.yml', 'teaser.yml']

describe.each(LIVE)('%s', (file) => {
  let workflow: Settings
  let jobs: Settings[]

  beforeAll(async () => {
    const isThere = (await workflowNames()).includes(file)
    workflow = isThere ? await readWorkflow(file) : {}
    jobs = jobsOf(workflow)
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
      for (const event of ['schedule', 'workflow_dispatch', 'push'] as const) {
        if (inside(workflow.on)[event] === undefined) continue
        expect(applies(only, { event, secret, variable })).toBe(true)
        expect(applies(only, { event, secret, variable, ref: 'refs/heads/pr-99-something' })).toBe(false)
        expect(applies(only, { event, secret, variable, ref: 'refs/tags/main' })).toBe(false)
      }
    }
  })

  it('takes its settings only from the environment called production, and never puts them in a script', () => {
    expect(jobs).toHaveLength(1)
    const [job = {}] = jobs
    expect(words(job.environment) || words(inside(job.environment).name)).toBe('production')
    // Whoever missed one is sent to the right place.
    const scripts = stepsOf(job).map(({ run }) => words(run))
    expect(scripts.join('\n')).toContain('Not saved in the environment called production:')
    const envs = [workflow, job, ...stepsOf(job)].flatMap(({ env }) => Object.entries(inside(env)))
    const secrets = envs.filter(([, value]) => words(value).includes('secrets.'))
    expect(secrets.length).toBeGreaterThan(0)
    for (const [name, value] of secrets) expect(value).toBe(`\${{ secrets.${name} }}`)
    // A script would print or run whatever was put there.
    for (const { run } of stepsOf(job)) expect(words(run)).not.toContain('${{')
  })

  // A script that comes with a package would otherwise run beside the secrets.
  it('lets no package run anything of its own while it is installed', () => {
    const installs = jobs.flatMap(stepsOf).flatMap(({ run }) => words(run).match(/npm (?:ci|install|i)\b.*/g) ?? [])
    for (const install of installs) expect(install).toMatch(/^npm ci --ignore-scripts$/)
  })

  it('uses nothing but the code and Node, and keeps nothing it printed', () => {
    const uses = jobs.flatMap(stepsOf).flatMap(({ uses: action }) => (action === undefined ? [] : [words(action)]))
    expect(uses.map((action) => action.split('@')[0])).toEqual(['actions/checkout', 'actions/setup-node'])
  })
})

it('runs once a night, or by hand with one choice that begins at only showing', async () => {
  const workflow = await readWorkflow('clean-up.yml')
  const on = inside(workflow.on)
  expect(Object.keys(on).toSorted()).toEqual(['schedule', 'workflow_dispatch'])
  const crons = listIn(on.schedule).map((one) => words(inside(one).cron))
  expect(crons).toHaveLength(1)
  // One minute of one hour, every day. That hour is between 10 at night and 6 in the morning in India.
  const [, minute, hour] = /^(\d+) (\d+) \* \* \*$/.exec(crons[0] ?? '') ?? []
  const inIndia = ((Number(hour) * 60 + Number(minute) + 330) / 60) % 24
  expect(inIndia >= 22 || inIndia < 6, `at ${String(inIndia)} in India`).toBe(true)

  const choices = inside(inside(on.workflow_dispatch).inputs)
  expect(Object.keys(choices).toSorted()).toEqual(['lost', 'what'])
  expect(choices.what).toMatchObject({ type: 'choice', default: 'show', options: ['show', 'clean'] })
  // Typed in by somebody who has looked, and only needed when there are more than usual.
  expect(inside(choices.lost).required ?? 'false').toBe('false')
  expect(inside(choices.lost).default ?? '').toBe('')
})

/** Another workflow of this same commit needs no id. */
const OURS = /^\.\/\.github\/workflows\/[\w-]+\.yml$/

it('every action is the one we looked at, by its full commit id', async () => {
  for (const name of await workflowNames()) {
    const used = [...(await textOf(name)).matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map(([, action]) => action ?? '')
    for (const action of used.filter((one) => !OURS.test(one))) expect(action, name).toMatch(/^[\w./-]+@[0-9a-f]{40}$/)
  }
})

it('a release is only ever started by hand', async () => {
  const { on } = await readWorkflow('deploy.yml')
  expect(typeof on === 'string' ? [on] : Object.keys(inside(on))).toEqual(['workflow_dispatch'])
})

it('the teaser goes out when it changes on main, or by hand, and never before it is switched on', async () => {
  const workflow = await readWorkflow('teaser.yml')
  const on = inside(workflow.on)
  expect(Object.keys(on).toSorted()).toEqual(['push', 'workflow_dispatch'])
  expect(on.push).toEqual({ branches: ['main'], paths: ['teaser/**', '.github/workflows/teaser.yml'] })
  const [job = {}] = jobsOf(workflow)
  for (const TEASER of ['', 'off', 'On please']) {
    expect(applies(job.if, { event: 'push', secret, variable: () => TEASER })).toBe(false)
  }
})

it('only the clean-up cleans, none can wipe, and only these know any secret', async () => {
  const names = await workflowNames()
  expect(names).toContain('clean-up.yml')
  for (const name of names) {
    const scripts = jobsOf(await readWorkflow(name))
      .flatMap(stepsOf)
      .map(({ run }) => words(run))
    expect(scripts.join('\n')).not.toMatch(/wipe|app-name/)
    if (name !== 'clean-up.yml') expect(scripts.join('\n')).not.toMatch(/npm run clean/)
  }
  const texts = await Promise.all(names.map(async (name) => ({ name, text: await textOf(name) })))
  const trusted = texts.filter(({ text }) => text.includes('secrets.')).map(({ name }) => name)
  // The others know the key for a model, and touch nothing that is live.
  expect(trusted.toSorted()).toEqual([...LIVE, 'check-ollama-key.yml', 'integrate-with-ai.yml'].toSorted())
})
