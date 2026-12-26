import { spawnSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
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
}

/** What GitHub would put in place of `${{ … }}`, for the simple kind we write. */
function work(
  expression: string,
  { event, inputs = {}, ref = 'refs/heads/main', secret, variable = () => '' }: Asked,
  failed = false,
) {
  const github = {
    event_name: event,
    ref,
    ref_name: ref.replace('refs/heads/', ''),
    event: { inputs, repository: { default_branch: 'main' } },
  }
  const secrets = new Proxy({}, { get: (_all, name) => secret(String(name)) })
  const vars = new Proxy({}, { get: (_all, name) => variable(String(name)) })
  const known = { github, inputs, secrets, vars, success: () => !failed, failure: () => failed, always: () => true }
  return runInNewContext(expression, known) as unknown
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
  const github = { CI: 'true', GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: asked.event, GITHUB_OUTPUT: '/dev/null' }
  if (!applies(job.if, asked)) return { ran: false, code, output }
  for (const step of stepsOf(job)) {
    const script = words(step.run)
    if (script === '' || /^npm (?:ci|install)\b/.test(script) || !applies(step.if, asked, code !== 0)) continue
    const env = { ...base, ...github, ...envOf(workflow, asked), ...envOf(job, asked), ...envOf(step, asked) }
    const done = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', fill(script, asked)], {
      cwd: folder,
      env,
      encoding: 'utf8',
      timeout: 60_000,
    })
    output += done.stdout + done.stderr
    if (done.status !== 0) code = done.status ?? 1
  }
  return { ran: true, code, output }
}

/** Every job, in the order they are written. One runs after another failed only when it says so itself. */
export function runWorkflow(workflow: Settings, asked: Asked, folder: string, base: Record<string, string>) {
  const results: Record<string, { ran: boolean; code: number; output: string }> = {}
  for (const [name, value] of Object.entries(inside(workflow.jobs))) {
    const job = inside(value)
    const needs = Array.isArray(job.needs) ? job.needs.map(words) : [words(job.needs)].filter(Boolean)
    const isHeldUp = needs.some((need) => results[need]?.code !== 0 || !results[need].ran)
    const mayRun = applies(job.if, asked, isHeldUp) && (!isHeldUp || words(job.if).includes('always'))
    results[name] = mayRun ? runJob(workflow, job, asked, folder, base) : { ran: false, code: 0, output: '' }
  }
  return results
}
