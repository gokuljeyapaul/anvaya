import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { PROJECT } from './house.js'

/** What belongs to the backend. The screens are built with `shared/`, so that goes with it. */
const BACKEND = ['api', 'db', 'shared']

/**
 * @param {string} cwd
 * @param {string} program
 * @param {string[]} given never a line for a shell
 * @returns {Promise<{ code: number | null, said: string }>}
 */
const run = (cwd, program, ...given) =>
  new Promise((resolve, reject) => {
    const child = spawn(program, given, { cwd })
    let said = ''
    child.stdout.on('data', (some) => (said += String(some)))
    child.stderr.on('data', (some) => (said += String(some)))
    child.once('error', reject)
    child.once('close', (code) => resolve({ code, said }))
  })

/** The same, for what has to work. @type {typeof run} */
async function must(cwd, program, ...given) {
  const done = await run(cwd, program, ...given)
  if (done.code !== 0) throw new Error(`${program} ${given[0] ?? ''}: ${done.said.slice(0, 2000)}`)
  return done
}

/** @param {string} commit */
function check(commit) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('That isn’t the id of a commit')
}

/** @param {string} main the commit of main that ours was put together with */
export async function isBackendChanged(main, project = PROJECT) {
  check(main)
  const { code, said } = await run(project, 'git', 'diff', '--quiet', '--no-ext-diff', main, '--', ...BACKEND)
  if (code !== 0 && code !== 1) throw new Error(`git diff: ${said.slice(0, 2000)}`)
  return code === 1
}

/**
 * A second folder beside ours, with our screens and main's backend. Each has its own `shared/`, because the packages of a
 * workspace are links into the folder they are in.
 *
 * @param {string} main
 */
export async function mainBeside(main, project = PROJECT) {
  check(main)
  const folder = await mkdtemp(join(dirname(project), 'main-beside-'))
  const remove = () => rm(folder, { recursive: true, force: true })
  try {
    const { said } = await must(project, 'git', 'write-tree')
    const archive = join(folder, 'files.tar')
    for (const [tree, ...only] of [[said.trim()], [main, ...BACKEND]]) {
      // A folder that one of the two doesn't have mustn't stay from the other.
      for (const old of only) await rm(join(folder, old), { recursive: true, force: true })
      const there = await Promise.all(
        only.map(async (one) => ({ one, ...(await run(project, 'git', 'cat-file', '-e', `${main}:${one}`)) })),
      )
      const paths = there.filter(({ code }) => code === 0).map(({ one }) => one)
      await must(project, 'git', 'archive', '--format=tar', '-o', archive, tree ?? '', '--', ...paths)
      await must(folder, 'tar', '-xf', archive)
    }
    await rm(archive)
    // Links to the same files, so this takes no time and no room.
    await must(project, 'cp', '-al', 'node_modules', join(folder, 'node_modules'))
    return { folder, remove }
  } catch (error) {
    await remove()
    throw error
  }
}
