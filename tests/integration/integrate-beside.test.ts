import { execFileSync } from 'node:child_process'
import { access, mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeEach, expect, it } from 'vitest'
import { isBackendChanged, mainBeside } from '../../scripts/integrate/beside.js'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let project = ''
let main = ''
const git = (...all: string[]) =>
  execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', ...all], { cwd: project })
    .toString()
    .trim()
async function write(path: string, text: string) {
  await mkdir(join(project, path, '..'), { recursive: true })
  await writeFile(join(project, path), text)
}
const commit = () => (git('add', '-A'), git('commit', '-qm', 'x'), git('rev-parse', 'HEAD'))

beforeEach(async () => {
  project = join(await newFolder(), 'ours')
  await mkdir(project)
  git('init', '-q')
  await write('.gitignore', 'node_modules\n')
  await write('api/index.js', 'old')
  await write('shared/index.js', 'old')
  await write('web-grey/index.html', 'old')
  main = commit()
  await mkdir(join(project, 'node_modules/@anvaya'), { recursive: true })
  await symlink('../../shared', join(project, 'node_modules/@anvaya/shared'))
})

it('knows whether the backend is another one than main’s', async () => {
  await write('web-grey/index.html', 'new')
  commit()
  expect(await isBackendChanged(main, project)).toBe(false)
  await write('shared/index.js', 'new')
  commit()
  expect(await isBackendChanged(main, project)).toBe(true)
})

it('puts the new screens beside main’s backend, with what they are built with', async () => {
  await write('web-grey/index.html', 'new')
  await write('api/index.js', 'new')
  await write('api/more.js', 'new')
  await write('shared/index.js', 'new')
  commit()
  const { folder, remove } = await mainBeside(main, project)
  const read = (path: string) => readFile(join(folder, path), 'utf8')
  expect(await read('web-grey/index.html')).toBe('new')
  expect(await read('api/index.js')).toBe('old')
  await expect(access(join(folder, 'api/more.js'))).rejects.toThrow()
  // Its own shared/, and not the one of the pull request.
  expect(await read('node_modules/@anvaya/shared/index.js')).toBe('old')
  await remove()
  await expect(access(folder)).rejects.toThrow()
  expect(await readFile(join(project, 'api/index.js'), 'utf8')).toBe('new')
})

it.each(['', 'main', '--output=x', 'abc; id'])('takes only the id of a commit: %j', async (against) => {
  await expect(isBackendChanged(against, project)).rejects.toThrow('commit')
})
