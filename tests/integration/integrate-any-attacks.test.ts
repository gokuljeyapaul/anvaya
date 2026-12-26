import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { beforeAll, describe, expect, it } from 'vitest'
import { MARKER } from '../../scripts/integrate/comment.js'
import { putTogether } from '../../scripts/integrate/put-together.js'
import { byUs, standInGitHub } from '../support/github-api'
import { runWith } from '../support/integrate-run'
import type { GitHub } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
const run = promisify(execFile)
type Files = Record<string, string | null>

/** So long that Git sees what was moved, also when a line of it is another one. */
const long = (word: string) => [...Array(30).keys()].map((n) => `line ${String(n)}`).join('\n') + `\n${word}\n`

/** Main and a pull request that both went on from the same files, and what comes of putting them together. */
async function wentOn(start: Files, main: Files, own: Files) {
  const folder = await newFolder()
  const git = async (...given: string[]) => (await run('git', given, { cwd: folder })).stdout.trim()
  const commit = async (files: Files) => {
    for (const [path, text] of Object.entries(files)) {
      const file = join(folder, path)
      await mkdir(dirname(file), { recursive: true })
      if (text === null) await rm(file)
      else await writeFile(file, text)
    }
    await git('add', '--all')
    await git('commit', '--quiet', '-m', 'x')
    return git('rev-parse', 'HEAD')
  }
  await git('init', '--quiet', '--initial-branch=main')
  await git('config', 'user.name', 'Try')
  await git('config', 'user.email', 'try@example.com')
  await commit(start)
  await git('checkout', '--quiet', '-b', 'own')
  const theirs = await commit(own)
  await git('checkout', '--quiet', 'main')
  await commit(main)
  return { taken: putTogether(theirs, folder), isThere: (path: string) => existsSync(join(folder, path)) }
}

describe('what a pull request moves into its design', () => {
  it.each(['api/src/help.ts', 'shared/src/help.ts', 'web/src/flows/help.ts'])(
    'takes no newer %s of main away',
    async (path) => {
      const start = { [path]: long('old'), 'web/src/main.tsx': 'x' }
      const { taken, isThere } = await wentOn(
        start,
        { [path]: long('newer in main') },
        { [path]: null, 'web/src/screens/help.ts': long('moved') },
      )
      expect([taken, taken === null || isThere(path)]).toEqual([null, true])
    },
  )

  it('takes nothing away that main has added to a folder meanwhile', async () => {
    const start = { 'web/src/flows/a.ts': long('a'), 'web/src/flows/b.ts': long('b'), 'web/src/main.tsx': 'x' }
    const { taken, isThere } = await wentOn(
      start,
      { 'web/src/flows/new.ts': long('new in main') },
      {
        ...{ 'web/src/flows/a.ts': null, 'web/src/flows/b.ts': null },
        ...{ 'web/src/ideas/a.ts': long('a'), 'web/src/ideas/b.ts': long('b') },
      },
    )
    const isAnywhere = ['flows', 'ideas'].some((folder) => isThere(`web/src/${folder}/new.ts`))
    expect(taken === null || isAnywhere).toBe(true)
  })
})

describe('the films of a pull request that is over', () => {
  let github: GitHub
  beforeAll(async () => void (github = await standInGitHub()))

  it('go also when an old one of somebody else can’t, or is gone already', async () => {
    const known = {
      assets: [
        { id: 4, name: 'pr-3-run-1-1-grey-whole.mp4', type: 'x', bytes: 1, label: 'Kept until 2020-01-01' },
        { id: 5, name: 'pr-12-run-70-1-grey-ask.mp4', type: 'x', bytes: 1 },
      ],
      comments: [byUs(70, `${MARKER}\n\n## integrate-it`)],
      pull: { number: 12, state: 'closed', merged_at: null },
      fails: /^DELETE \/releases\/assets\/4$/,
    }
    const { now } = await runWith(github, await newFolder(), 'clear', { action: 'closed', known })
    expect(now.assets?.map(({ id }) => id)).not.toContain(5)
  })
})
