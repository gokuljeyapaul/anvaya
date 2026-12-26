import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { expect } from 'vitest'
import { readYaml } from './yaml'
import type { Yaml } from './yaml'

const WORKFLOWS = fileURLToPath(new URL('../../.github/workflows/', import.meta.url))

export type Settings = Record<string, Yaml>
export const workflowNames = () => readdir(WORKFLOWS)
export const textOf = (name: string) => readFile(WORKFLOWS + name, 'utf8')

export async function readWorkflow(name: string): Promise<Settings> {
  expect(await workflowNames(), 'the workflows').toContain(name)
  return inside(readYaml(await textOf(name)))
}

/** The settings inside another, or none. */
export const inside = (value: Yaml | undefined): Settings =>
  typeof value === 'object' && !Array.isArray(value) ? value : {}
export const words = (value: Yaml | undefined): string => (typeof value === 'string' ? value : '')
export const listIn = (value: Yaml | undefined): Yaml[] => (Array.isArray(value) ? value : [])
export const jobsOf = (workflow: Settings) => Object.values(inside(workflow.jobs)).map(inside)
export const stepsOf = (job: Settings) => listIn(job.steps).map(inside)

/** How GitHub was asked to run it. */
export interface Asked {
  event: 'schedule' | 'workflow_dispatch' | 'push'
  inputs?: Record<string, string>
  ref?: string
  /** What the secret with this name holds. Empty when nobody has saved it. */
  secret: (name: string) => string
  /** The same for a setting that is no secret. */
  variable?: (name: string) => string
  /** The machine's folder for what is only needed meanwhile. */
  temp?: string
  /** The commit it runs on. */
  sha?: string
  /** How the jobs before this one went. */
  needs?: Record<string, Went>
  /** What the steps before this one said. */
  steps?: Record<string, { outputs: Record<string, string> }>
  /** Which one of several of the same job this is. */
  matrix?: Record<string, string>
}
export interface Went {
  result: 'success' | 'failure' | 'cancelled' | 'skipped'
  outputs?: Record<string, string>
}

/** Whatever isn't there is empty, as with GitHub. */
const allOf = (known: Record<string, { result?: string; outputs?: Record<string, string> }> = {}) =>
  new Proxy({}, { get: (_all, name) => ({ result: '', outputs: {}, ...known[String(name)] }) })

/** What GitHub would put in place of `${{ … }}`, for the simple kind we write. */
function work(
  expression: string,
  {
    event,
    inputs = {},
    ref = 'refs/heads/main',
    secret,
    variable = () => '',
    sha = '',
    temp = '',
    needs,
    steps,
    matrix = {},
  }: Asked,
  failed = false,
) {
  const github = {
    event_name: event,
    sha,
    token: 'made-up-github-token',
    ref,
    ref_name: ref.replace('refs/heads/', ''),
    event: { inputs, repository: { default_branch: 'main' } },
  }
  const secrets = new Proxy({}, { get: (_all, name) => secret(String(name)) })
  const vars = new Proxy({}, { get: (_all, name) => variable(String(name)) })
  const known = {
    runner: { temp },
    ...{ github, inputs, matrix, secrets, vars, needs: allOf(needs), steps: allOf(steps) },
    ...{ success: () => !failed, failure: () => failed, always: () => true, cancelled: () => false },
  }
  // A name with a hyphen in it would be a sum here.
  const readable = expression.replaceAll(/\.(\w+(?:-\w+)+)/g, "['$1']")
  return runInNewContext(readable, known) as unknown
}

export const fill = (text: string, asked: Asked): string =>
  text.replaceAll(/\$\{\{(.*?)\}\}/g, (_all, expression: string) => {
    const value = work(expression, asked)
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : ''
  })

export function applies(condition: Yaml | undefined, asked: Asked, failed = false): boolean {
  if (condition === undefined) return !failed
  const expression = words(condition).replace(/^\$\{\{(.*)\}\}$/, '$1')
  const isAsked = Boolean(work(expression, asked, failed))
  return isAsked && (!failed || /always|failure/.test(expression))
}

export const envOf = (settings: Settings, asked: Asked): Record<string, string> =>
  Object.fromEntries(Object.entries(inside(settings.env)).map(([name, value]) => [name, fill(words(value), asked)]))

/** Runs the job's own scripts on this machine, as GitHub would. Installing packages is left out. */
export function runJob(workflow: Settings, job: Settings, asked: Asked, folder: string, base: Record<string, string>) {
  let [code, output] = [0, '']
  if (!applies(job.if, asked)) return { ran: false, code, output, summary: '', outputs: {} }
  const notes = mkdtempSync(join(tmpdir(), 'anvaya-notes-'))
  const [GITHUB_OUTPUT, GITHUB_STEP_SUMMARY] = [join(notes, 'output'), join(notes, 'summary')]
  const github = {
    CI: 'true',
    GITHUB_ACTIONS: 'true',
    GITHUB_EVENT_NAME: asked.event,
    GITHUB_OUTPUT,
    GITHUB_STEP_SUMMARY,
  }
  const steps: Required<Asked>['steps'] = {}
  asked = { ...asked, steps }
  writeFileSync(GITHUB_STEP_SUMMARY, '')
  for (const step of stepsOf(job)) {
    const script = words(step.run)
    if (script === '' || /^npm (?:ci|install)\b/.test(script) || !applies(step.if, asked, code !== 0)) continue
    writeFileSync(GITHUB_OUTPUT, '')
    const env = { ...base, ...github, ...envOf(workflow, asked), ...envOf(job, asked), ...envOf(step, asked) }
    const done = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', fill(script, asked)], {
      cwd: folder,
      env,
      encoding: 'utf8',
      timeout: 60_000,
    })
    output += done.stdout + done.stderr
    if (done.status !== 0) code = done.status ?? 1
    if (words(step.id) !== '') steps[words(step.id)] = { outputs: outputsIn(readFileSync(GITHUB_OUTPUT, 'utf8')) }
  }
  const summary = readFileSync(GITHUB_STEP_SUMMARY, 'utf8')
  rmSync(notes, { recursive: true })
  const outputs = Object.fromEntries(
    Object.entries(inside(job.outputs)).map(([name, value]) => [name, fill(words(value), asked)]),
  )
  return { ran: true, code, output, summary, outputs }
}

const outputsIn = (said: string): Record<string, string> =>
  Object.fromEntries(
    said
      .split('\n')
      .filter(Boolean)
      .map((line) => [line.replace(/=.*$/, ''), line.replace(/^[^=]*=/, '')]),
  )

type Ran = ReturnType<typeof runJob>

const NOT_RUN: Ran = { ran: false, code: 0, output: '', summary: '', outputs: {} }
const howItWent = ({ ran, code, outputs }: Ran): Went => ({
  result: !ran ? 'skipped' : code === 0 ? 'success' : 'failure',
  outputs,
})
const needsOf = ({ needs }: Settings) => (Array.isArray(needs) ? needs.map(words) : [words(needs)].filter(Boolean))

/**
 * Every job, in the order they are written. One runs after another failed only when it says so itself. A job that calls
 * another workflow does nothing here: `asked.needs` has how it went, or else it went well.
 */
export function runWorkflow(workflow: Settings, asked: Asked, folder: string, base: Record<string, string>) {
  const results: Record<string, Ran> = {}
  const went: Record<string, Went> = {}
  for (const [name, value] of Object.entries(inside(workflow.jobs))) {
    const job = inside(value)
    const now = { ...asked, needs: went }
    const isHeldUp = needsOf(job).some((need) => went[need]?.result !== 'success')
    const mayRun = applies(job.if, now, isHeldUp) && (!isHeldUp || words(job.if).includes('always'))
    const ran = mayRun ? runJob(workflow, job, now, folder, base) : NOT_RUN
    results[name] = ran
    const called = job.uses !== undefined && mayRun ? asked.needs?.[name] : undefined
    went[name] = called ?? howItWent(ran)
  }
  return results
}
