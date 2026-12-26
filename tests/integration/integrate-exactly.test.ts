import { execFile } from 'node:child_process'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { isBackendChanged } from '../../scripts/integrate/beside.js'
import { temporaryFolders } from '../support/temporary'
import { inside, readWorkflow, stepsOf, words } from '../support/workflow'

/** Which commit play.yml plays, and with which backends. Its own lines are run in a small repository. */
const newFolder = temporaryFolders()
const run = promisify(execFile)
const SCRIPTS = fileURLToPath(new URL('../../scripts/integrate/', import.meta.url))
const steps = stepsOf(inside(inside((await readWorkflow('play.yml')).jobs).play))
const step = steps.find((one) => words(one.run).includes('put-together')) ?? {}

/** A commit with another backend, and a main that has gone on since. */
async function repository() {
  const folder = await newFolder()
  const git = async (...given: string[]) => (await run('git', given, { cwd: folder })).stdout.trim()
  await git('init', '--quiet', '--initial-branch=main')
  await git('config', 'user.name', 'Try')
  await git('config', 'user.email', 'try@example.com')
  await mkdir(join(folder, 'api'))
  const commit = async (file: string, text: string) => {
    await writeFile(join(folder, file), text)
    await git('add', '--all')
    await git('commit', '--quiet', '-m', file)
    return git('rev-parse', 'HEAD')
  }
  const first = await commit('api/a.js', '1')
  await git('checkout', '--quiet', '-b', 'own')
  const own = await commit('api/a.js', '2')
  await git('checkout', '--quiet', 'main')
  const main = await commit('web.js', '3')
  return { folder, git, first, own, main }
}

/** As GitHub does it: the checkout, and then the step. */
async function together({ exactly, patch = '' }: { exactly: boolean; patch?: string }) {
  const { folder, git, ...commits } = await repository()
  await git('checkout', '--quiet', '--detach', exactly ? commits.own : commits.main)
  const given = join(await newFolder(), 'env')
  await appendFile(given, '')
  const values: Record<string, string> = {
    '${{ inputs.commit }}': commits.own,
    '${{ inputs.patch }}': patch,
    '${{ inputs.exactly }}': String(exactly),
  }
  const env = Object.fromEntries(
    Object.entries(inside(step.env)).map(([name, value]) => [name, values[words(value)] ?? '?']),
  )
  // Main's own script is there at that moment.
  const lines = words(step.run).replace('scripts/integrate/', SCRIPTS)
  await run('bash', ['-e', '-c', lines], {
    cwd: folder,
    env: { ...process.env, ...env, GITHUB_ENV: given, RUNNER_TEMP: await newFolder() },
  })
  const against = /^AGAINST=(.*)$/m.exec(await readFile(given, 'utf8'))?.[1] ?? ''
  return { ...commits, folder, against, head: await git('rev-parse', 'HEAD') }
}

it('plays a release exactly as it was tested, and with its own backend only', async () => {
  const { head, own, against } = await together({ exactly: true })
  expect([head, against]).toEqual([own, ''])
})

it('plays a pull request together with main, and with both backends when it changes that', async () => {
  const { head, own, main, against, folder } = await together({ exactly: false })
  expect([own, main]).not.toContain(head)
  expect(against).toBe(main)
  expect(await isBackendChanged(against, folder)).toBe(true)
  expect((await together({ exactly: false, patch: 'changes' })).against).toBe('')
})
