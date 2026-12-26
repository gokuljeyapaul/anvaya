import { describe, expect, it } from 'vitest'
import { issueOf, releaseOf } from '../support/releases-on-github'
import type { OnGitHub } from '../support/releases-on-github'
import { releasesHere, SLOW } from '../support/releasing'
import type { Went } from '../support/workflow'

describe('Deploy, before and after it touches what is live', () => {
  const { deployJob, LAST, commits } = releasesHere()

  describe('choosing', () => {
    const choose = (asked: string, known: Partial<OnGitHub>) =>
      deployJob('choose', { inputs: { release: asked } }, known)
    const both = () => ({
      releases: [releaseOf('v0.2.0', commits().wall), ...LAST().releases],
      tags: { 'v0.1.0': commits().first, 'v0.2.0': commits().wall },
    })

    it(
      'takes the newest, shows what is in it, and says when it goes back',
      async () => {
        const newest = await choose('', both())
        expect(newest.outputs).toEqual({ version: 'v0.2.0', commit: commits().wall, back: '', live: '' })
        expect(newest.summary).toContain('61 of 100')
        expect(newest.summary).toContain('What is in it')
        const tried = {
          ...both(),
          releases: [releaseOf('v0.2.0', commits().wall, { name: 'v0.2.0: failed' }), ...LAST().releases],
        }
        expect((await choose('v0.1.0', tried)).outputs).toMatchObject({ version: 'v0.1.0', back: 'v0.2.0' })
      },
      SLOW,
    )

    it.each<[string, string, () => Partial<OnGitHub>, string]>([
      ['a branch', 'main', both, 'no release with that tag'],
      ['a tag that was moved', '', () => ({ ...both(), tags: { 'v0.2.0': commits().first } }), 'Somebody moved it'],
      ['a commit that is not on main', '', () => ({ ...both(), compared: 'diverged' }), 'isn’t on main'],
      [
        'one without its own note',
        '',
        () => ({ ...both(), releases: [releaseOf('v0.2.0', commits().wall, { assets: [] })] }),
        'can’t be trusted',
      ],
    ])(
      'refuses %s',
      async (_what, asked, known, why) => {
        const { code, summary, outputs } = await choose(asked, known())
        expect([code, outputs.commit]).toEqual([1, ''])
        expect(summary).toContain(why)
      },
      SLOW,
    )
  })

  describe('telling how it went', () => {
    const known = (health: unknown) => ({
      releases: [releaseOf('v0.2.0', commits().wall), ...LAST().releases],
      issues: [issueOf('v0.2.0')],
      health,
    })
    const tell = (result: Went['result'], begun: string, health: unknown) =>
      deployJob(
        'tell',
        {
          needs: {
            choose: { result: 'success', outputs: { version: 'v0.2.0' } },
            deploy: { result, outputs: { begun } },
          },
        },
        known(health),
      )

    it(
      'marks the release as live, the one before as over, and says so where the owners were told',
      async () => {
        const { code, names, changes } = await tell('success', 'yes', { ok: true, version: 'v0.2.0' })
        expect([code, names]).toEqual([0, ['v0.2.0: live', 'v0.1.0: was live']])
        expect(changes.at(-1)).toMatchObject({ path: '/issues/40/comments' })
        expect(JSON.stringify(changes.at(-1)?.sent)).toContain('v0.2.0 is live')
        // They were called once, when it was released.
        expect(JSON.stringify(changes)).not.toMatch(/@\w/)
      },
      SLOW,
    )

    it.each<[Went['result'], string, unknown, string, string]>([
      ['failure', 'yes', { ok: true, version: 'v0.1.0' }, 'v0.1.0 answers', 'v0.2.0: failed'],
      ['cancelled', 'yes', null, 'Nothing answers', 'v0.2.0: failed'],
      // Green, and yet somebody else answers there.
      ['success', 'yes', { ok: true }, 'not which version', 'v0.2.0: failed'],
      ['failure', '', { ok: true, version: 'v0.1.0' }, 'before anything was changed', 'v0.2.0'],
      ['skipped', '', null, 'before anything was changed', 'v0.2.0'],
    ])(
      'is red and tells what is there now, after %s, begun: %j, answering %j',
      async (result, begun, health, said, name) => {
        const { code, names, changes } = await tell(result, begun, health)
        expect(code).toBe(1)
        expect(names).toEqual([name, 'v0.1.0: live'])
        expect(JSON.stringify(changes.at(-1)?.sent)).toContain(said)
      },
      SLOW,
    )
  })
})
