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
const LIVE = ['clean-up.yml', 'deploy.yml', 'families-are-here.yml', 'set-up.yml', 'start-fresh.yml', 'teaser.yml']
/** These know only the place for testing, and may empty it. */
const TESTING = ['empty-test-place.yml', 'live-test.yml']
const environmentOf = (job: Settings) => words(job.environment) || words(inside(job.environment).name)
const knowsSecrets = (job: Settings) => JSON.stringify(job).includes('secrets.')

describe.each([...LIVE, ...TESTING])('%s', (file) => {
  const home = TESTING.includes(file) ? 'staging' : 'production'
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
    expect(jobs.length).toBeGreaterThan(0)
    for (const job of jobs) {
      // Telling how a deployment went is the only thing that writes, and it knows no secret.
      const mayWrite = file === 'deploy.yml' && job === inside(inside(workflow.jobs).tell)
      // Choosing looks up which workflow made a release, and knows no secret either.
      const mayLook = file === 'deploy.yml' && job === inside(inside(workflow.jobs).choose)
      const more = mayLook ? { actions: 'read' } : {}
      expect(job.permissions ?? { contents: 'read' }).toEqual(
        mayWrite ? { contents: 'write', issues: 'write' } : { contents: 'read', ...more },
      )
      if (mayWrite || mayLook) expect(knowsSecrets(job)).toBe(false)
      expect(Number(words(job['timeout-minutes']))).toBeGreaterThan(0)
      expect(Number(words(job['timeout-minutes']))).toBeLessThanOrEqual(30)
      expect(job['continue-on-error']).toBeUndefined()
    }
  })

  it('runs only on main', () => {
    expect(jobs.length).toBeGreaterThan(0)
    const inputs = { what: 'empty' }
    for (const { if: only } of jobs) {
      for (const event of ['schedule', 'workflow_dispatch', 'push'] as const) {
        if (inside(workflow.on)[event] === undefined) continue
        expect(applies(only, { event, secret, variable, inputs })).toBe(true)
        expect(applies(only, { event, secret, variable, inputs, ref: 'refs/heads/pr-99-something' })).toBe(false)
        expect(applies(only, { event, secret, variable, inputs, ref: 'refs/tags/main' })).toBe(false)
      }
    }
  })

  it('takes its settings only from its own environment, and never puts them in a script', () => {
    const trusted = jobs.filter(knowsSecrets)
    expect(trusted.length).toBeGreaterThan(0)
    for (const job of trusted) {
      expect(environmentOf(job)).toBe(home)
      // Whoever missed one is sent to the right place.
      const scripts = stepsOf(job).map(({ run }) => words(run))
      expect(scripts.join('\n')).toContain(`Not saved in the environment called ${home}:`)
    }
    const all = jobs.flatMap((job) => [job, ...stepsOf(job)])
    const envs = [workflow, ...all].flatMap(({ env }) => Object.entries(inside(env)))
    const secrets = envs.filter(([, value]) => words(value).includes('secrets.'))
    expect(secrets.length).toBeGreaterThan(0)
    for (const [name, value] of secrets) expect(value).toBe(`\${{ secrets.${name} }}`)
    // A script would print or run whatever was put there.
    for (const { run } of all) expect(words(run)).not.toContain('${{')
  })

  // A script that comes with a package would otherwise run beside the secrets.
  it('lets no package run anything of its own while it is installed', () => {
    const installs = jobs.flatMap(stepsOf).flatMap(({ run }) => words(run).match(/npm (?:ci|install|i)\b.*/g) ?? [])
    for (const install of installs) expect(install).toMatch(/^npm ci --ignore-scripts$/)
  })

  it('uses nothing but the code and Node, and keeps nothing it printed', () => {
    const uses = jobs.flatMap(stepsOf).flatMap(({ uses: action }) => (action === undefined ? [] : [words(action)]))
    const each = jobs.filter(({ steps }) => JSON.stringify(steps).includes('uses')).length
    const allowed = Array.from({ length: each }, () => ['actions/checkout', 'actions/setup-node']).flat()
    expect(uses.map((action) => action.split('@')[0])).toEqual(allowed)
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

it.each(['release.yml', 'deploy.yml'])('%s is only ever started by hand', async (file) => {
  const { on } = await readWorkflow(file)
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
      .join('\n')
    expect(scripts).not.toMatch(/wipe|app-name/)
    if (name !== 'clean-up.yml') expect(scripts).not.toMatch(/npm run clean/)
    if (!TESTING.includes(name)) expect(scripts).not.toMatch(/place -- testing|test:live/)
    if (name !== 'start-fresh.yml') expect(scripts).not.toMatch(/place -- live empty/)
  }
  const texts = await Promise.all(names.map(async (name) => ({ name, text: await textOf(name) })))
  const trusted = texts.filter(({ text }) => text.includes('secrets.')).map(({ name }) => name)
  // The last three touch nothing that is live. Two know the key for a model, and one only looks whether there are keys.
  const others = ['check-ollama-key.yml', 'integrate-with-ai.yml', 'release.yml']
  expect(trusted.toSorted()).toEqual([...LIVE, ...TESTING, ...others].toSorted())
})

it('whatever empties the testing place cannot know what is live, and never runs for a pull request', async () => {
  for (const name of TESTING) {
    const workflow = await readWorkflow(name)
    expect(jobsOf(workflow).map(environmentOf)).not.toContain('production')
    expect(await textOf(name)).not.toMatch(/environment: production|SARVAM|RESEND|CLOUDFLARE|OLLAMA/)
    expect(inside(workflow.concurrency)).toEqual({ group: 'testing-place', 'cancel-in-progress': 'false' })
    // A release calls it, which is only ever started by hand.
    const by = name === 'live-test.yml' ? ['workflow_call', 'workflow_dispatch'] : ['schedule', 'workflow_dispatch']
    expect(Object.keys(inside(workflow.on)).toSorted()).toEqual(by)
  }
})

it('a live test always tidies up on a machine of its own, and has no choice that could cost money', async () => {
  const { on, jobs } = await readWorkflow('live-test.yml')
  expect(inside(on).workflow_dispatch).toBe('')
  expect(Object.keys(inside(inside(on).workflow_call))).toEqual(['outputs'])
  const { 'leave-nothing': last = {} } = inside(jobs)
  expect(inside(last).needs).toBe('journeys')
  expect(applies(inside(last).if, { event: 'workflow_dispatch', secret }, true)).toBe(true)
})

it('starting afresh is agreed to by a person between looking and emptying', async () => {
  const { jobs, concurrency, on } = await readWorkflow('start-fresh.yml')
  const { look = {}, agree = {}, empty = {} } = inside(jobs)
  expect(inside(agree).environment).toBe('start-fresh')
  expect(inside(agree).needs).toBe('look')
  expect(inside(empty).needs).toBe('agree')
  expect(inside(look).needs).toBeUndefined()
  expect(concurrency).toEqual((await readWorkflow('families-are-here.yml')).concurrency)
  expect(inside(inside(inside(on).workflow_dispatch).inputs).what).toMatchObject({
    type: 'choice',
    default: 'show',
    options: ['show', 'empty'],
  })
})

it('no job that gets keys reads a cache, because any other run on main could have put something into it', async () => {
  const files = await workflowNames()
  const all = await Promise.all(
    files.map(async (file) => jobsOf(await readWorkflow(file)).map((job) => ({ file, job }))),
  )
  const withKeys = all.flat().filter(({ job }) => environmentOf(job) || knowsSecrets(job))
  expect(withKeys.map(({ file }) => file)).toEqual(expect.arrayContaining([...LIVE, ...TESTING]))
  for (const { file, uses, how } of withKeys.flatMap(({ file, job }) =>
    stepsOf(job).map((step) => ({ file, uses: words(step.uses).split('@')[0], how: inside(step.with) })),
  )) {
    // Others may keep something without being told, so a new one is looked at first. These two only hand files from job to
    // job, and whoever reads such a file believes nothing in it: scripts/integrate/ai/left.js.
    const looked = ['', 'actions/checkout', 'actions/setup-node']
    if (file === 'integrate-with-ai.yml') looked.push('actions/upload-artifact', 'actions/download-artifact')
    expect(looked, `${file}: is there a cache in it?`).toContain(uses)
    // Left to itself, it may decide to keep one.
    if (uses === 'actions/setup-node') expect(how, file).toMatchObject({ 'package-manager-cache': 'false' })
    expect(how.cache, file).toBeUndefined()
  }
})

describe('a release', () => {
  let jobs: Settings
  let workflow: Settings
  beforeAll(async () => {
    workflow = await readWorkflow('release.yml')
    jobs = inside(workflow.jobs)
  })
  const job = (name: string) => inside(jobs[name])

  it('never knows what is live, and only looks whether the testing place has its keys', () => {
    expect(JSON.stringify(workflow)).not.toMatch(/production|CLOUDFLARE|SARVAM|OLLAMA|RESEND/)
    const trusted = Object.keys(jobs).filter((name) => knowsSecrets(job(name)))
    expect(trusted).toEqual(['testing-place'])
    expect(job('testing-place').environment).toBe('staging')
    // It runs no code of ours, let alone anybody else's.
    expect(stepsOf(job('testing-place')).filter(({ uses }) => uses !== undefined)).toEqual([])
  })

  it('writes in one job, which knows no key and installs nothing', () => {
    const writes = Object.keys(jobs).filter((name) => JSON.stringify(job(name).permissions ?? '').includes('write'))
    expect(workflow.permissions).toEqual({ contents: 'read' })
    expect(writes).toEqual(['publish'])
    const scripts = stepsOf(job('publish')).map(({ run }) => words(run))
    expect(scripts.filter(Boolean)).toEqual(['node scripts/release/publish.js'])
  })

  it('is compared with the commit that was released, wherever the tag is by now', () => {
    const scripts = stepsOf(job('compatible')).map(({ run }) => words(run))
    const get = scripts.find((one) => one.includes('git clone'))
    expect(get).toContain('checkout --quiet "$LAST_COMMIT"')
    expect(get).not.toContain('"$LAST"')
  })

  it('never puts what somebody typed or wrote into a script', () => {
    for (const { run } of Object.keys(jobs).flatMap((name) => stepsOf(job(name))))
      expect(words(run)).not.toContain('${{')
  })

  it('begins at only checking, never overlaps another, and has an end', () => {
    const { inputs } = inside(inside(workflow.on).workflow_dispatch)
    expect(inside(inputs).what).toMatchObject({ default: 'check only', options: ['check only', 'release'] })
    expect(workflow.concurrency).toEqual({ group: 'release', 'cancel-in-progress': 'false' })
    for (const name of Object.keys(jobs)) {
      if (job(name).uses === undefined) expect(Number(words(job(name)['timeout-minutes']))).toBeLessThanOrEqual(30)
    }
  })
})
