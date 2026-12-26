import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const WHO = { GIT_AUTHOR_NAME: 'Arjun', GIT_AUTHOR_EMAIL: 'arjun@example.com' }
const MERGES = { GIT_COMMITTER_NAME: 'Meera', GIT_COMMITTER_EMAIL: 'meera@example.com', GIT_CONFIG_GLOBAL: '/dev/null' }

/** A small repository with a history of its own, and the real scripts of a release in it. */
export async function makesHistory(folder: string) {
  const git = (...words: string[]) =>
    execFileSync('git', words, { cwd: folder, encoding: 'utf8', env: { ...process.env, ...WHO, ...MERGES } }).trim()
  const write = async (path: string, text: string) => {
    await mkdir(dirname(join(folder, path)), { recursive: true })
    await writeFile(join(folder, path), text)
  }
  const head = () => git('rev-parse', 'HEAD')

  git('init', '--quiet', '--initial-branch=main')
  for (const path of ['scripts/release', 'scripts/integrate', 'tests/journeys/support/left-out.ts', 'package.json'])
    await cp(join(ROOT, path), join(folder, path), { recursive: true })
  await symlink(join(ROOT, 'node_modules'), join(folder, 'node_modules'))
  await write('.gitignore', 'node_modules\n')
  await write('online.json', '{ "design": "app", "front": "teaser" }')
  await write('web/index.html', '<!doctype html>')
  await write(
    'api/wrangler.jsonc',
    '{\n  // A note\n  "secrets": { "required": ["OLD_KEY"] },\n  "vars": { "MOST": "5", "WEB_ORIGIN": "https://anvaya.dabll.ing" },\n}\n',
  )
  await write('docs/FEATURES.md', '| Searching | Not built | |\n| Asking | Works | |\n')
  await write('evals/recorded/one.json', '{}')
  await write(
    'docs/openapi.json',
    JSON.stringify({ paths: { '/v1/me': { get: { operationId: 'me', responses: {} } } } }),
  )
  await write('db/migrations/0001_people.sql', '-- Everybody.\ncreate table person (id int primary key, name text);\n')
  git('add', '-A')
  git('commit', '--quiet', '-m', 'The beginning')

  return {
    git,
    head,
    write,
    read: (path: string) => readFile(join(folder, path), 'utf8'),
    /** As a pull request is merged here. Gives back the commit of the merge. */
    merges: async (number: number, title: string, files: Record<string, string>) => {
      git('checkout', '--quiet', '-b', `pr-${String(number)}`)
      for (const [path, text] of Object.entries(files)) await write(path, text)
      git('add', '-A')
      git('commit', '--quiet', '-m', title)
      git('checkout', '--quiet', 'main')
      const subject = `Merge pull request #${String(number)} from nishthara/pr-${String(number)}`
      git('merge', '--quiet', '--no-ff', '-m', subject, '-m', title, `pr-${String(number)}`)
      return head()
    },
  }
}
