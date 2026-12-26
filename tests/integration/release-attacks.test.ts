import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { chooseRelease } from '../../scripts/release/releases.js'
import { deploysHere } from '../support/deploying'
import { issueOf, releaseOf } from '../support/releases-on-github'
import type { OnGitHub } from '../support/releases-on-github'
import { releasesHere, SLOW } from '../support/releasing'
import type { Went } from '../support/workflow'

/** Attacks on Release and Deploy. Nothing here leaves this machine. */
describe('what is put back, and what was tried with it', () => {
  const { release, deployJob, LAST, commits } = releasesHere()
  const choose = (asked: string, known: Partial<OnGitHub>) => deployJob('choose', { inputs: { release: asked } }, known)
  const tell = (result: Went['result'], begun: string, health: unknown) =>
    deployJob(
      'tell',
      {
        needs: {
          choose: { result: 'success', outputs: { version: 'v0.2.0' } },
          deploy: { result, outputs: { begun } },
        },
      },
      {
        releases: [releaseOf('v0.2.0', commits().wall), ...LAST().releases],
        issues: [issueOf('v0.2.0')],
        health,
      },
    )
  const said = (changes: unknown[]) => JSON.stringify(changes.at(-1))

  it(
    'a release that was compared with v0.1.0 doesn’t go online over v0.2.0 as if that had been tried',
    async () => {
      // Made while v0.1.0 was live. Then somebody deploys v0.2.0, and after that this one.
      const { on } = await release({ inputs: { version: 'v0.3.0' } }, LAST())
      const known = {
        releases: [
          ...on.releases.filter(({ tag_name: tag }) => tag === 'v0.3.0'),
          releaseOf('v0.2.0', commits().merged, { name: 'v0.2.0: live', prerelease: false }),
          releaseOf('v0.1.0', commits().first, { name: 'v0.1.0: was live' }),
        ],
        tags: { 'v0.1.0': commits().first, 'v0.2.0': commits().merged, 'v0.3.0': commits().wall },
      }
      const { code, outputs, summary } = await choose('v0.3.0', known)
      // If v0.3.0 isn't well, v0.2.0 is put back on its database. Nobody has tried that, and nobody is told.
      const isKnown = code !== 0 || JSON.stringify([outputs, summary]).includes('v0.2.0')
      expect(isKnown).toBe(true)
    },
    SLOW,
  )

  it(
    'when the machine died after it began, nobody is told that nothing was changed',
    async () => {
      // A machine that dies gives no outputs, so `begun` is empty. The new version answers.
      const { changes } = await tell('failure', '', { ok: true, version: 'v0.2.0' })
      expect(said(changes)).not.toContain('What was live still is')
    },
    SLOW,
  )

  it(
    'one that failed and still answers is remembered as tried, so that going back from it is tried first',
    async () => {
      const { names } = await tell('failure', 'yes', { ok: true, version: 'v0.2.0' })
      const releases = [
        releaseOf('v0.2.0', commits().wall, { name: names[0] }),
        releaseOf('v0.1.0', commits().first, { name: names[1] }),
      ]
      const tags = { 'v0.1.0': commits().first, 'v0.2.0': commits().wall }
      expect((await choose('v0.1.0', { releases, tags })).outputs.back).toBe('v0.2.0')
    },
    SLOW,
  )

  it(
    'going back stops when the tag of the newer one was moved, whose migrations it is tried with',
    async () => {
      const known = {
        releases: [releaseOf('v0.2.0', commits().wall, { name: 'v0.2.0: failed' }), ...LAST().releases],
        tags: { 'v0.1.0': commits().first, 'v0.2.0': commits().first },
      }
      expect((await choose('v0.1.0', known)).code).toBe(1)
    },
    SLOW,
  )

  it('a person who gives the live release a nicer name doesn’t make Deploy forget that it is live', () => {
    const [newer, older] = [releaseOf('v0.2.0', 'a', { name: 'v0.2.0: live, with titles' }), releaseOf('v0.1.0', 'b')]
    expect(chooseRelease([newer, older], 'v0.1.0')).toMatchObject({ back: 'v0.2.0' })
  })
})

describe('what counts as checked', () => {
  const { release, deployJob, LAST, history } = releasesHere()

  it(
    'a look at the testing place that failed is not the same as having none',
    async () => {
      const went = (result: Went['result'], outputs = {}): Went => ({ result, outputs })
      const needs = {
        begin: went('success', { version: 'v0.2.0', last: 'v0.1.0' }),
        regression: went('success', { tests: '4321' }),
        compatible: went('success'),
        // Its machine died, or somebody stopped it. The keys may all be there.
        'testing-place': went('failure'),
        'live-test': went('skipped'),
      }
      const { ran, code, output } = await deployJob('check', { needs }, LAST(), 'release.yml')
      expect([ran, code], output).toEqual([true, 1])
    },
    SLOW,
  )

  it(
    'the first release gets no points for a comparison that nobody made',
    async () => {
      const { ran } = await release({}, {})
      const note = gunzipSync(Buffer.from(ran.check?.outputs.note ?? '', 'base64')).toString()
      expect(note).toContain('nothing to compare')
      expect(note).not.toContain('what people have now goes on working | 30 of 30 | It went well')
    },
    SLOW,
  )

  it(
    'what came to main without a merge of a pull request counts as a change, and as a risk',
    async () => {
      const { git, write, head } = history()
      await write('db/migrations/0003_a_place.sql', '-- Where.\nalter table person add column place text;\n')
      await write('api/src/access/y.ts', '')
      git('add', '-A')
      git('commit', '--quiet', '-m', 'Where they live (#9)')
      const [before, sha] = [git('rev-parse', 'HEAD^'), head()]
      const known = {
        releases: [releaseOf('v0.1.0', before, { name: 'v0.1.0: live' })],
        tags: { 'v0.1.0': before },
      }
      git('tag', '--force', 'v0.1.0', before)
      const { ran } = await release({ sha }, known)
      const note = gunzipSync(Buffer.from(ran.check?.outputs.note ?? '', 'base64')).toString()
      expect(note).toContain('a place')
      expect(note).toContain('It touches the database')
    },
    SLOW,
  )
})

describe('a family that could not try it to the end', () => {
  const deploy = deploysHere()

  it(
    'is told to the job that tells the owners, and not only on the page of the run',
    async () => {
      const well = await deploy({ known: { answering: ['made-up-old', 'made-up-new'] } })
      const stopped = await deploy({
        fails: 'npm run try-live',
        code: 2,
        known: { answering: ['made-up-old', 'made-up-new'] },
      })
      expect([well.code, stopped.code]).toEqual([0, 0])
      expect(stopped.outputs).not.toEqual(well.outputs)
    },
    SLOW,
  )
})
