import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readlink, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { findDesign } from '../../scripts/integrate/ai/design'
import { openRepository } from '../../scripts/integrate/ai/git'
import { putOnDisk } from '../../scripts/integrate/ai/put-on-disk'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
const ASK = 'web-grey/src/Ask.tsx'

/** A real repository, because a pull request may hold links and other things that are no plain files. */
describe('a pull request’s files', () => {
  let folder: string
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8' }).trim()
  async function write(path: string, text: string) {
    await mkdir(dirname(join(folder, path)), { recursive: true })
    await writeFile(join(folder, path), text)
  }
  function save(): string {
    git('add', '-A')
    git('-c', 'user.name=x', '-c', 'user.email=x@example.com', 'commit', '-qm', 'x')
    return git('rev-parse', 'HEAD')
  }
  beforeEach(async () => {
    folder = await newFolder()
    git('init', '-q')
    await write(ASK, 'ask\n')
    await write('web-grey/package.json', '{}')
    await write('.github/workflows/a.yml', 'on: push')
    await write('outside.txt', 'a secret')
  })

  it('are read as data, without links, and only the design’s own', async () => {
    await symlink('../../outside.txt', join(folder, 'web-grey/src/link.ts'))
    await symlink('/etc', join(folder, 'web-grey/src/away'))
    await write('web-grey/src/picture.png', '\0\0')
    const design = findDesign(openRepository(folder), save(), [ASK])
    expect(design).toEqual({
      ok: true,
      files: { [ASK]: 'ask\n' },
      others: ['web-grey/src/away', 'web-grey/src/link.ts', 'web-grey/src/picture.png'],
      folders: ['web-grey/src/'],
    })
  })

  it('belong to one design, or nobody is asked', async () => {
    await write('web/src/screens/ask/Ask.tsx', 'x')
    const sha = save()
    const repository = openRepository(folder)
    expect(findDesign(repository, sha, ['web/src/screens/ask/Ask.tsx'])).toMatchObject({
      folders: ['web/src/screens/', 'web/src/components/'],
      files: { 'web/src/screens/ask/Ask.tsx': 'x' },
    })
    expect(findDesign(repository, sha, ['docs/API.md'])).toMatchObject({ ok: false })
    expect(findDesign(repository, sha, [ASK, 'web/src/screens/ask/Ask.tsx'])).toMatchObject({ ok: false })
  })

  it('become one commit on top, with nothing else changed, and no file is ever opened', async () => {
    await symlink('../../outside.txt', join(folder, 'web-grey/src/link.ts'))
    const parent = save()
    const changes = { [ASK]: 'connected\n', 'web-grey/src/new/B.tsx': 'b\n' }
    const sha = openRepository(folder).commit({ parent, changes, message: 'Integrated\n\nBy a machine' })
    expect(git('rev-parse', `${sha}^`)).toBe(parent)
    expect(git('diff', '--name-status', parent, sha).split('\n')).toEqual([`M\t${ASK}`, 'A\tweb-grey/src/new/B.tsx'])
    expect(git('show', `${sha}:${ASK}`)).toBe('connected')
    expect(git('status', '--porcelain')).toBe('')
    expect(await readFile(join(folder, ASK), 'utf8')).toBe('ask\n')
  })

  it('are put on the disk, but never through a link', async () => {
    await putOnDisk(folder, { [ASK]: 'connected\n', 'web-grey/src/new/B.tsx': 'b\n' })
    expect(await readFile(join(folder, ASK), 'utf8')).toBe('connected\n')
    expect(await readFile(join(folder, 'web-grey/src/new/B.tsx'), 'utf8')).toBe('b\n')

    const outside = await newFolder()
    await symlink(outside, join(folder, 'web-grey/src/away'))
    await symlink(join(folder, 'outside.txt'), join(folder, 'web-grey/src/link.ts'))
    for (const path of ['web-grey/src/away/a.ts', 'web-grey/src/away/b/a.ts', 'web-grey/src/link.ts', '../x.ts']) {
      await expect(putOnDisk(folder, { [path]: 'x' }), path).rejects.toThrow()
    }
    expect(await readFile(join(folder, 'outside.txt'), 'utf8')).toBe('a secret')
    expect(await readlink(join(folder, 'web-grey/src/link.ts'))).toContain('outside.txt')
  })
})
