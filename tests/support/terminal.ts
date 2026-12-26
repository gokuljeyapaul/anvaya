import { execFileSync, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { cp, mkdir, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll } from 'vitest'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** A copy of this repository to run commands in. Never holds anybody's own api/.dev.vars, which git ignores. */
export async function copyRepository(folder: string, devVars: string): Promise<void> {
  const listed = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  const needed = listed
    .split('\n')
    .filter((file) =>
      /^(?:api|db|scripts|shared|teaser)\/|^web(?:-\w+)?\/index\.html$|^[^/]+\.(?:js|json|ts)$/.test(file),
    )
  for (const file of needed) {
    await mkdir(dirname(join(folder, file)), { recursive: true })
    await cp(join(ROOT, file), join(folder, file))
  }
  await symlink(join(ROOT, 'node_modules'), join(folder, 'node_modules'))
  await writeFile(join(folder, 'api', '.dev.vars'), devVars)
}

export interface Command {
  output: () => string
  /** Its exit code, once it has ended by itself. */
  ended: Promise<number | null>
  /** Ends it and everything it started, with no chance to tidy up. */
  crash: () => Promise<void>
}

/** Runs npm scripts as somebody at a keyboard would. Any still running are ended after the tests. */
export function runsScripts(): (
  folder: string,
  script: string,
  env: Record<string, string>,
  words?: string[],
) => Command {
  const running = new Set<Command>()
  afterAll(() => Promise.all([...running].map((command) => command.crash())))
  return (folder, script, env, words = []) => {
    const { PATH = '', HOME = '' } = process.env
    // Its own group, so everything it starts can be ended with it.
    const child = spawn('npm', ['run', script, ...(words.length > 0 ? ['--', ...words] : [])], {
      cwd: folder,
      env: { PATH, HOME, ...env },
      detached: true,
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text: Buffer) => (output += text.toString()))
    const ended = new Promise<number | null>((resolve) => child.once('close', resolve))
    const command: Command = {
      ended,
      output: () => output,
      crash: () => {
        running.delete(command)
        return crash(child)
      },
    }
    running.add(command)
    return command
  }
}

function crash(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.pid === undefined || child.exitCode !== null) {
      resolve()
      return
    }
    child.once('close', () => {
      resolve()
    })
    process.kill(-child.pid, 'SIGKILL')
  })
}

export function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => {
        resolve(port)
      })
    })
  })
}
