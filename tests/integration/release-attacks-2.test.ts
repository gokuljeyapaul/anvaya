import { describe, expect, it } from 'vitest'
import { liveOf } from '../../scripts/release/releases.js'
import type { Release } from '../../scripts/release/releases.js'
import { issueOf, releaseOf } from '../support/releases-on-github'
import type { OnGitHub } from '../support/releases-on-github'
import { releasesHere, SLOW } from '../support/releasing'

/** A second round of attacks on Release and Deploy. Nothing here leaves this machine. The run here is number 123. */
describe('what is written down and told after a deployment', () => {
  const { release, deployJob, LAST, commits } = releasesHere()
  const BOT = { login: 'github-actions[bot]' }
  const states = (...names: string[]) =>
    names.map((name) => ({
      name,
      url: '',
      uploader: BOT,
      created_at: `2026-01-0${name.includes('-999-') ? '3' : '1'}`,
    }))
  const tell = (known: Partial<OnGitHub>, at = '2026-02-01') =>
    deployJob(
      'tell',
      {
        needs: {
          choose: { result: 'success', outputs: { version: 'v0.2.0', at } },
          deploy: { result: 'success', outputs: { begun: 'yes', tried: 'yes' } },
        },
      },
      { issues: [issueOf('v0.2.0')], ...known },
    )
  /** Run 123 put v0.2.0 online. Later run 999 put v0.3.0 online. */
  const later = () => [
    releaseOf('v0.3.0', commits().wall, { name: 'v0.3.0: live', assets: states('state-999-1-live.json') }),
    releaseOf('v0.2.0', commits().merged, {
      name: 'v0.2.0: was live',
      assets: states('state-123-0-live.json', 'state-999-1-was-live.json'),
    }),
  ]

  it(
    'an older run of Deploy that is run again, all of it, is written down as the last one',
    async () => {
      const { code, releases, names } = await tell({ releases: later(), health: { ok: true, version: 'v0.2.0' } })
      expect([code, names]).toEqual([0, ['v0.3.0: was live', 'v0.2.0: live']])
      // The titles are right, but the files are what counts when the address doesn't answer.
      expect(liveOf(releases as unknown as Release[])?.tag_name).toBe('v0.2.0')
    },
    SLOW,
  )

  it(
    'when only the telling is run again after a newer deployment, a good one isn’t called a bad one',
    async () => {
      const { changes, names } = await tell(
        { releases: later(), health: { ok: true, version: 'v0.3.0' } },
        '2026-01-02',
      )
      expect(JSON.stringify(changes)).toContain('v0.3.0 answers')
      expect(JSON.stringify(changes)).not.toContain('did not go well')
      expect(names).not.toContain('v0.2.0: failed')
    },
    SLOW,
  )

  it.each([
    ['went well', 'v0.2.0', 'v0.2.0 is live'],
    ['did not', 'v0.1.0', 'did not go well'],
  ])(
    'the owners are told that it %s, also when GitHub takes no file beside the release',
    async (_how, version, said) => {
      const releases = [releaseOf('v0.2.0', commits().wall), ...LAST().releases]
      const { changes, code, names } = await tell({ releases, health: { ok: true, version }, refusesFiles: true })
      const comments = changes.filter(({ path }) => path === '/issues/40/comments')
      expect(JSON.stringify(comments[0])).toContain(said)
      expect(JSON.stringify(comments[1])).toContain('couldn’t be written down')
      // The owners first. And what was refused stops nothing after it.
      expect(changes[0]?.path).toBe('/issues/40/comments')
      expect(names[0]).toMatch(/: (?:live|failed)$/)
      expect(code).toBe(1)
    },
    SLOW,
  )

  it(
    'a late answer of the bad one, right after the good one was put back, is not believed',
    async () => {
      const releases = [releaseOf('v0.2.0', commits().wall), ...LAST().releases]
      const [bad, good] = [
        { ok: true, version: 'v0.2.0' },
        { ok: true, version: 'v0.1.0' },
      ]
      const { names } = await tell({ releases, health: [bad, good, bad, good] })
      expect(names).toEqual(['v0.2.0: failed', 'v0.1.0: live'])
    },
    SLOW,
  )

  it(
    'when the tag of what is live was moved, Release doesn’t say to make a new release, which it refuses',
    async () => {
      const { isRed, summary } = await release({}, { ...LAST(), tags: { 'v0.1.0': commits().wall } })
      expect(isRed).toBe(true)
      expect(summary).toContain('Somebody moved it')
      expect(summary).not.toContain('Make a new release')
      expect(summary).toContain(commits().first)
    },
    SLOW,
  )
})
