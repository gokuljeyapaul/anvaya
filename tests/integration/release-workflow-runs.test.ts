import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { releaseOf } from '../support/releases-on-github'
import { releasesHere, SLOW } from '../support/releasing'
import type { Asked, Went } from '../support/workflow'

describe('Release, when it runs', () => {
  const { release, LAST, commits } = releasesHere()

  it(
    'makes the tag on the tested commit, a release that is not live yet, and tells both owners once',
    async () => {
      const { ran, changes, on, isRed } = await release(
        {},
        {
          ...LAST(),
          pulls: {
            7: {
              merge_commit_sha: commits().merged,
              title: 'Look @everybody at #1 <b>',
              user: { login: 'arjun' },
              body: '## What a person can do now\n\n@all of them see a title.',
            },
          },
        },
      )
      expect(isRed, JSON.stringify(ran)).toBe(false)
      expect(changes.map(({ method, path }) => `${method} ${path}`)).toEqual([
        'POST /git/refs',
        'POST /releases',
        'POST /releases/900/assets',
        'PATCH /releases/900',
        'POST /issues',
      ])
      expect(changes[0]?.sent).toEqual({ ref: 'refs/tags/v0.2.0', sha: commits().wall })
      expect(changes[2]?.sent).toMatchObject({
        version: 'v0.2.0',
        commit: commits().wall,
        live: 'went well',
        last: 'v0.1.0',
        run: 123,
      })
      expect(on.releases.at(-1)).toMatchObject({ draft: false, prerelease: true, make_latest: 'false' })

      const note = String(changes[1]?.sent.body)
      expect(note).not.toMatch(/@\w/)
      const read = note.replaceAll('\\', '')
      for (const said of [
        '4321 tests',
        '60 journeys',
        'What they call it',
        'New, and has to be saved: NEW_KEY',
        'MOST was 5 and is 6',
        'Searching: not built',
        'see a title',
        'It touches the database, who may see what',
      ])
        expect(read).toContain(said)
      // The other one isn't known to GitHub, so its number could be of something else.
      expect(note).toContain('[#7](https://github.com/nishthara/anvaya/pull/7)')
      expect(note).not.toContain('/pull/8')

      const told = JSON.stringify(changes[4]?.sent)
      expect(told.match(/@\w+/g)).toEqual(['@gokuljeyapaul', '@ArunaSivaram'])
    },
    SLOW,
  )

  it(
    'only checks unless it is told more, and says so',
    async () => {
      const { ran, changes, isRed, summary } = await release({ inputs: { what: 'check only' } }, LAST())
      expect([isRed, changes, ran.publish?.ran]).toEqual([false, [], false])
      expect(summary).toContain('Only checked')
      expect(gunzipSync(Buffer.from(ran.check?.outputs.note ?? '', 'base64')).toString()).toContain('How sure we are')
    },
    SLOW,
  )

  it.each<[string, Partial<Asked>, Went['result']]>([
    ['the tests', { needs: { regression: { result: 'failure' } } }, 'success'],
    ['the tests, stopped by somebody', { needs: { regression: { result: 'cancelled' } } }, 'success'],
    ['the comparison', {}, 'failure'],
    ['the design that goes online', { needs: { design: { result: 'failure' } } }, 'success'],
    ['the live test', { needs: { 'live-test': { result: 'failure' } } }, 'success'],
  ])(
    'releases nothing, and is red, when this fails: %s',
    async (_what, more, compatible) => {
      const { ran, changes, summary, isRed } = await release(more, LAST(), compatible)
      expect([isRed, changes, ran.publish?.ran]).toEqual([true, [], false])
      expect(summary).toContain('No release')
    },
    SLOW,
  )

  it(
    'goes without a live test only while nobody asked for one, and says it plainly',
    async () => {
      const without = { secret: (name: string) => (name === 'SUPABASE_URL' ? '' : 'a-made-up-key') }
      const { isRed, changes, summary } = await release(without, LAST())
      expect(isRed).toBe(false)
      expect(summary.replaceAll('\\', '')).toContain(
        '| not tested | Not saved in the environment staging: SUPABASE_URL',
      )
      expect(changes[2]?.sent.live).toBe('')

      const needed = await release({ ...without, variable: (name) => (name === 'LIVE_TEST' ? 'required' : '') }, LAST())
      expect([needed.isRed, needed.changes]).toEqual([true, []])
    },
    SLOW,
  )

  it(
    'refuses to compare with a release whose tag was moved',
    async () => {
      const { ran, changes, summary } = await release({}, { ...LAST(), tags: { 'v0.1.0': commits().wall } })
      expect([ran.begin?.code, changes]).toEqual([1, []])
      expect(summary).toContain('v0.1.0')
    },
    SLOW,
  )

  it(
    'finds its way again, as the guide says, when the live release has lost its file',
    async () => {
      const [last, health] = [LAST(), { ok: true, version: 'v0.2.0' }]
      const live = releaseOf('v0.2.0', commits().merged, { assets: [] })
      const tags = { ...last.tags, 'v0.2.0': commits().merged }
      const stopped = await release({}, { releases: [live, ...last.releases], tags, health })
      expect([stopped.ran.begin?.code, stopped.changes]).toEqual([1, []])
      // Somebody deletes the release, and leaves its tag.
      const { isRed, changes } = await release(
        { inputs: { version: 'v0.3.0' } },
        { releases: last.releases, tags, health },
      )
      expect(isRed).toBe(false)
      expect(changes[2]?.sent).toMatchObject({ version: 'v0.3.0', last: 'v0.1.0' })
    },
    SLOW,
  )

  it.each<[string, string, string]>([
    ['a number that is not above the newest', 'v0.1.0', 'must be above v0.1.0'],
    ['something else than a number', 'v1; echo hello', 'looks like v0.2.0'],
  ])(
    'refuses %s',
    async (_what, version, why) => {
      const { ran, changes, summary } = await release({ inputs: { version } }, LAST())
      expect([ran.begin?.code, ran.publish?.ran, changes]).toEqual([1, false, []])
      expect(summary).toContain(why)
    },
    SLOW,
  )

  it(
    'never moves a tag that somebody made in the meantime',
    async () => {
      const { ran, changes, on } = await release(
        {},
        { ...LAST(), tags: { 'v0.1.0': commits().first, 'v0.2.0': commits().first } },
      )
      expect(ran.publish?.code).toBe(1)
      expect(changes.map(({ path }) => path)).toEqual(['/git/refs'])
      expect(on.tags['v0.2.0']).toBe(commits().first)
    },
    SLOW,
  )

  it(
    'is not made twice of the same commit',
    async () => {
      const { summary, changes } = await release({ sha: commits().first }, LAST())
      expect(summary).toContain('This is v0.1.0 already')
      expect(changes).toEqual([])
    },
    SLOW,
  )
})
