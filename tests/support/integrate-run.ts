import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { REPOSITORY } from './github-api'
import type { Known, standInGitHub } from './github-api'

export type GitHub = Awaited<ReturnType<typeof standInGitHub>>
const SCRIPTS = fileURLToPath(new URL('../../scripts/integrate/', import.meta.url))

export interface Plan {
  known?: Partial<Known>
  action?: string
  label?: string
  labels?: string[]
  from?: string
  author?: string
  sender?: string
  again?: string
  /** The number somebody typed, when it isn't GitHub that began it. */
  byHand?: string
  /** What the other job left behind. */
  files?: Record<string, string | Uint8Array>
  env?: Record<string, string>
}

/** The file in which GitHub tells a run why it began. */
async function toldIn(
  folder: string,
  { byHand, action, label, labels = ['integrate-it'], from = REPOSITORY, ...who }: Plan,
) {
  const file = join(folder, 'event.json')
  const head = { sha: 'abcdef0123', ref: '$(id);`id`', repo: { full_name: from } }
  const pull = { number: 12, title: '$(touch /tmp/evil) `id`', user: { login: who.author }, head }
  const event = { repository: { node_id: 'R_1' }, action, label: { name: label }, sender: { login: who.sender } }
  if (byHand !== undefined) {
    await writeFile(file, JSON.stringify({ inputs: { number: byHand }, sender: event.sender }))
    return file
  }
  await writeFile(
    file,
    JSON.stringify({ ...event, pull_request: { ...pull, labels: labels.map((name) => ({ name })) } }),
  )
  return file
}

/** The same pull request, as GitHub answers when it is asked now. */
const pullNow = ({ action, author, labels = ['integrate-it'], from = REPOSITORY }: Plan) => ({
  ...{ number: 12, state: action === 'closed' ? 'closed' : 'open', user: { login: author } },
  labels: labels.map((name) => ({ name })),
  head: { sha: 'abcdef0123', ref: '$(id);`id`', repo: { full_name: from } },
})

/** Runs one of our scripts as the workflow does, beside a GitHub that isn't one. */
export async function runWith(
  github: GitHub,
  folder: string,
  script: string,
  { known = {}, files, env = {}, ...some }: Plan = {},
) {
  const plan = { action: 'synchronize', author: 'arjun', sender: 'arjun', ...some }
  const [output, film] = [join(folder, 'output'), join(folder, 'film')]
  await writeFile(output, '')
  if (files) await mkdir(film)
  for (const [name, content] of Object.entries(files ?? {})) await writeFile(join(film, name), content)
  const event = await toldIn(folder, plan)
  const now = github.begin({ pull: pullNow(plan), ...known })
  const child = spawn(process.execPath, [join(SCRIPTS, `${script}.js`)], {
    env: {
      ...github.env,
      GITHUB_EVENT_PATH: event,
      GITHUB_OUTPUT: output,
      GITHUB_ACTOR: plan.sender,
      GITHUB_TRIGGERING_ACTOR: plan.again ?? plan.sender,
      GITHUB_RUN_ID: '77',
      GITHUB_RUN_ATTEMPT: '2',
      GITHUB_SERVER_URL: 'https://github.test',
      FILM: film,
      NUMBER: plan.byHand ?? '12',
      COMMIT: 'abcdef0123',
      ACTION: plan.action,
      ...env,
    },
  })
  let said = ''
  child.stdout.on('data', (some) => (said += String(some)))
  child.stderr.on('data', (some) => (said += String(some)))
  const code = await new Promise<number | null>((resolve) => child.on('exit', resolve))
  const outputs = Object.fromEntries(
    (await readFile(output, 'utf8')).split('\n').flatMap((line) => (line ? [line.split('=')] : [])),
  ) as Record<string, string>
  return { code, said, outputs, now, asked: github.asked.map(({ method, path }) => `${method} ${path}`) }
}
