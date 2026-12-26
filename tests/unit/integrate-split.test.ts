import { describe, expect, it } from 'vitest'
import { lookAt, split } from '../../scripts/integrate/split.js'

type File = string | { sha: string; mode?: string }
/** A tree as GitHub tells it. */
const tree = (files: Record<string, File>) =>
  Object.entries(files).map(([path, file]) => ({
    ...{ path, type: 'blob', mode: '100644' },
    ...(typeof file === 'string' ? { sha: file } : file),
  }))
const BASE = {
  'api/src/index.ts': 'a1',
  'db/migrations/0001_people.sql': 'm1',
  'web/src/main.tsx': 'w1',
  'package.json': 'p1',
  'docs/API.md': 'd1',
}
const splits = (own: Record<string, File>, now: Record<string, File> = BASE) =>
  split({ before: tree(BASE), main: tree(now), own: tree(own) })

describe('what a pull request changes in the backend', () => {
  it('takes only what is the backend’s, and puts it on today’s main', () => {
    const own = {
      ...BASE,
      'api/src/index.ts': 'a2',
      'shared/src/mood.ts': 's1',
      'web/src/main.tsx': 'w2',
      'docs/API.md': 'd2',
    }
    expect(splits(own)).toEqual({
      backend: [
        { path: 'api/src/index.ts', mode: '100644', type: 'blob', sha: 'a2' },
        { path: 'shared/src/mood.ts', mode: '100644', type: 'blob', sha: 's1' },
      ],
      tests: [],
      byHand: [],
      clash: [],
    })
  })

  it('also takes away what the pull request took away', () => {
    const own = Object.fromEntries(Object.entries(BASE).filter(([path]) => path !== 'api/src/index.ts'))
    expect(splits(own).backend).toEqual([{ path: 'api/src/index.ts', mode: '100644', type: 'blob', sha: null }])
  })

  it('doesn’t take an old branch for a change', () => {
    const now = { ...BASE, 'api/src/index.ts': 'a9', 'api/src/new.ts': 'n1' }
    expect(splits({ ...BASE, 'web/src/main.tsx': 'w2' }, now).backend).toEqual([])
    // Nor what main has already.
    expect(splits({ ...BASE, 'api/src/index.ts': 'a9' }, now).backend).toEqual([])
  })

  it('says which files both have changed, because it can’t put those together', () => {
    const now = { ...BASE, 'api/src/index.ts': 'a9' }
    const own = { ...BASE, 'api/src/index.ts': 'a2', 'db/migrations/0002_moods.sql': 'm2' }
    expect(splits(own, now)).toMatchObject({ clash: ['api/src/index.ts'] })
  })

  it('names what an owner has to look at, and never takes it', () => {
    const own = {
      ...BASE,
      'package.json': 'p2',
      'api/package.json': 'p3',
      '.github/workflows/verify.yml': 'g1',
      'scripts/evil.js': 'e1',
      'evals/words.json': 'v1',
      'vite.config.ts': 'c1',
      'api/link': { sha: 'l1', mode: '120000' },
      'api/other-repository': { sha: 'o1', mode: '160000' },
    }
    const { backend, byHand } = splits(own)
    expect(backend).toEqual([])
    expect(byHand).toEqual([
      ...['.github/workflows/verify.yml', 'api/link', 'api/other-repository', 'api/package.json'],
      ...['evals/words.json', 'package.json', 'scripts/evil.js', 'vite.config.ts'],
    ])
  })

  it('never takes a file whose name could mean something', () => {
    const odd = ['api/src/`$(id)`.ts', 'api/src/a\nb.ts', 'shared/[x](https://evil.test).ts', 'db/@nishthara.sql']
    const { backend, byHand } = splits({ ...BASE, ...Object.fromEntries(odd.map((path) => [path, 'x1'])) })
    expect(backend).toEqual([])
    expect(byHand).toEqual(Array(4).fill('a file with an unusual name'))
  })

  it('leaves tests aside, because they can be for either', () => {
    expect(splits({ ...BASE, 'tests/unit/mood.test.ts': 't1' })).toMatchObject({
      backend: [],
      tests: ['tests/unit/mood.test.ts'],
    })
  })
})

describe('what can be seen without running anything', () => {
  const look = (own: Record<string, File>, texts: Record<string, string> = {}, now: Record<string, File> = BASE) =>
    lookAt({ ...splits(own, now), before: tree(BASE), main: tree(now), own: tree(own), texts })

  it('finds a migration with a number that main has, and one that was changed', () => {
    expect(look({ ...BASE, 'db/migrations/0001_moods.sql': 'm2' })).toEqual([
      'The number of `db/migrations/0001_moods.sql` is taken in `main`',
    ])
    expect(look({ ...BASE, 'db/migrations/0001_people.sql': 'm9' })).toEqual([
      '`db/migrations/0001_people.sql` is in `main` already, and a migration is never changed afterwards',
    ])
    expect(look({ ...BASE, 'db/migrations/0002_moods.sql': 'm2' })).toEqual([])
  })

  it('finds a request that is new, and that no changed journey uses', () => {
    const own = { ...BASE, 'shared/src/contract/moods.ts': 's1' }
    const texts = { s1: "export const moods = endpoints({\n  seeMood: {\n    method: 'GET',\n" }
    expect(look(own, texts)).toEqual(['No changed journey uses the new request `seeMood`, or is refused it'])
    const withJourney = { ...own, 'tests/journeys/20-moods.journey.ts': 'j1' }
    expect(look(withJourney, { ...texts, j1: "arjun.call('seeMood')\nexpectRefused(ravi, 'seeMood')" })).toEqual([])
  })

  it('finds a file in a folder that the backend doesn’t have', () => {
    expect(look({ ...BASE, 'api/helpers/mood.ts': 'x1' })).toEqual([
      '`api/helpers/mood.ts` is in a folder that `main` doesn’t have',
    ])
    expect(look({ ...BASE, 'api/src/mood.ts': 'x1' })).toEqual([])
  })
})
