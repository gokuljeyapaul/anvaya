import { execFile } from 'node:child_process'
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { putTogether } from '../../scripts/integrate/put-together.js'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
const run = promisify(execFile)
type Files = Record<string, string | null>

const START: Files = {
  'web/src/copy/en.ts': 'start',
  'web/src/main.tsx': 'start',
  'api/a.js': 'start',
  'package.json': 'start',
}

/** A repository in which main and a design both went on, with main in it now. */
async function wentOn(main: Files, own: Files) {
  const folder = await newFolder()
  const git = async (...given: string[]) => (await run('git', given, { cwd: folder })).stdout.trim()
  const commit = async (files: Files) => {
    for (const [path, text] of Object.entries(files)) {
      const file = join(folder, path)
      await mkdir(dirname(file), { recursive: true })
      await rm(file, { force: true })
      if (text?.startsWith('-> ')) await symlink(text.slice(3), file)
      else if (text !== null) await writeFile(file, text)
    }
    await git('add', '--all')
    await git('commit', '--quiet', '-m', 'x')
    return git('rev-parse', 'HEAD')
  }
  await git('init', '--quiet', '--initial-branch=main')
  await git('config', 'user.name', 'Try')
  await git('config', 'user.email', 'try@example.com')
  await commit(START)
  await git('checkout', '--quiet', '-b', 'own')
  const theirs = await commit(own)
  await git('checkout', '--quiet', 'main')
  await commit(main)
  return { taken: putTogether(theirs, folder), read: (path: string) => readFile(join(folder, path), 'utf8'), git }
}

describe('a design and main that both went on', () => {
  it('are put together: the design as it is in the pull request, on main’s backend', async () => {
    const { taken, read, git } = await wentOn(
      { 'web/src/copy/en.ts': 'main', 'web/src/main.tsx': 'main', '.prettierignore': 'main', 'api/a.js': 'main' },
      { 'web/src/copy/en.ts': 'own', 'web/src/main.tsx': null, '.prettierignore': 'own', 'web/src/new.tsx': 'own' },
    )
    expect(taken?.toSorted()).toEqual(['.prettierignore', 'web/src/copy/en.ts', 'web/src/main.tsx'])
    expect([await read('web/src/copy/en.ts'), await read('.prettierignore'), await read('api/a.js')]).toEqual([
      'own',
      'own',
      'main',
    ])
    await expect(read('web/src/main.tsx')).rejects.toThrow()
    expect(await git('status', '--porcelain')).toBe('')
    expect((await git('log', '-1', '--format=%P')).split(' ')).toHaveLength(2)
  })

  it('say nothing when nothing clashes', async () => {
    expect((await wentOn({ 'api/a.js': 'main' }, { 'web/src/main.tsx': 'own' })).taken).toEqual([])
  })

  it.each([
    'api/a.js',
    'db/a.sql',
    'shared/a.ts',
    'scripts/a.js',
    '.github/workflows/a.yml',
    'package.json',
    'tests/a.ts',
    'web/src/flows/a.ts',
    'web/package.json',
    'AGENTS.md',
    'docs/a.js',
  ])('stop when %s clashes, even beside a design', async (path) => {
    const [main, own] = ['main', 'own'].map((text) => ({ [path]: text, 'web/src/main.tsx': text }))
    expect((await wentOn(main ?? {}, own ?? {})).taken).toBeNull()
  })

  it('stop at a link to somewhere else, and at a name that could mean something', async () => {
    expect((await wentOn({ 'web/src/main.tsx': 'main' }, { 'web/src/main.tsx': '-> /etc/passwd' })).taken).toBeNull()
    const odd = 'web/src/a b\nX=1.ts'
    expect((await wentOn({ [odd]: 'main' }, { [odd]: 'own' })).taken).toBeNull()
  })

  it('take only the id of a commit', () => {
    expect(putTogether('--help', '/')).toBeNull()
  })
})
