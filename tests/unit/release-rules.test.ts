import { describe, expect, it } from 'vitest'
import { plain } from '../../scripts/release/plain.js'
import { chooseRelease, liveOf, nameOf, stateFile, stateOf } from '../../scripts/release/releases.js'
import type { Release, State } from '../../scripts/release/releases.js'
import { scoreOf, WEIGHTS, whatFailed } from '../../scripts/release/score.js'
import type { Proven } from '../../scripts/release/score.js'
import { compareVersions, isVersion, newestOf, nextAfter } from '../../scripts/release/versions.js'

describe('the number of a release', () => {
  it('starts at v0.1.0, and goes up by what changed', () => {
    expect(nextAfter(null, true)).toBe('v0.1.0')
    expect(nextAfter('v0.1.0', false)).toBe('v0.1.1')
    expect(nextAfter('v0.9.4', true)).toBe('v0.10.0')
  })

  it('goes by number, not by letter, and leaves out other tags', () => {
    expect(newestOf(['ready/pr-01', 'v0.9.0', 'v0.10.0', 'v1', 'v2.0.0-rc1', 'vv3.0.0'])).toBe('v0.10.0')
    expect(newestOf([])).toBeNull()
    expect(compareVersions('v0.2.0', 'v0.10.0')).toBeLessThan(0)
  })

  it.each(['1.0.0', 'v1.0', 'v01.0.0', 'v1.0.0\n', 'v1.0.0; rm -rf /', '', null, 'main'])('is never %j', (text) => {
    expect(isVersion(text)).toBe(false)
  })
})

describe('what somebody else wrote', () => {
  it.each([
    ['@everybody look', /@\w/],
    ['see https://evil.example.com now', /https?:\/\/\w/],
    ['see www.evil.example.com now', /www\.\w/],
    ['fixes #12', /#\d/],
    ['![x](y)', /!\[/],
    ['[x](y)', /(?<!\\)\[/],
    ['<img src=x>', /(?<!\\)</],
    ['<!-- hidden -->', /hidden/],
    ['a | b', /(?<!\\)\|/],
    ['one\n## two', /\n/],
    ['`run`', /(?<!\\)`/],
    ['&commat;all', /(?<!\\)&/],
    ['ab\u202ecd', /\u202e/],
  ])('calls nobody, links nowhere and formats nothing: %j', (text, never) => {
    expect(plain(text)).not.toMatch(never)
  })

  it('is short, and stays readable', () => {
    expect(plain('A parent can post for their child')).toBe('A parent can post for their child')
    expect(plain('a'.repeat(900)).length).toBeLessThan(310)
    expect(plain(undefined)).toBe('')
  })
})

const EVERYTHING: Proven = {
  regression: 'success',
  design: 'success',
  compatible: 'success',
  live: 'success',
  testingPlace: 'ready',
  isFirst: false,
  isLiveNeeded: false,
  isHelpMissing: false,
  isUnplayed: false,
  film: { played: 4, all: 4 },
  phones: true,
  tamil: true,
  covered: { used: 100, all: 100 },
  changes: 3,
  risky: [],
  attempt: 1,
  bugs: 0,
  aiDays: 5,
}

describe('how sure we are', () => {
  it('is 100 only when everything was proven', () => {
    expect(Object.values(WEIGHTS).reduce((sum, one) => sum + one, 0)).toBe(100)
    expect(scoreOf(EVERYTHING).total).toBe(100)
  })

  it.each<[string, Partial<Proven>]>([
    ['no live test', { live: 'skipped' }],
    ['no film', { film: { played: 0, all: 4 } }],
    ['a film that stops halfway', { film: { played: 3, all: 4 } }],
    ['nothing to compare with', { isFirst: true }],
    ['no real phones', { phones: false }],
    ['nobody who speaks Tamil', { tamil: false }],
    ['requests that no journey uses', { covered: { used: 50, all: 100 } }],
    ['many changes', { changes: 40 }],
    ['a change at the database', { risky: ['the database'] }],
    ['a second try', { attempt: 2 }],
    ['an open bug', { bugs: 1 }],
    ['an old look at the AI', { aiDays: 60 }],
    ['nobody knows how old', { aiDays: null }],
    ['nobody knows how many bugs', { bugs: null }],
  ])('goes down with %s, and says what would raise it', (_what, less) => {
    const { total, lines } = scoreOf({ ...EVERYTHING, ...less })
    expect(total).toBeLessThan(100)
    const lower = lines.filter(({ points, most }) => points < most)
    expect(lower).toHaveLength(1)
    expect(lower[0]?.raise).toMatch(/\w+/)
  })

  it('names what was not tested', () => {
    const { lines } = scoreOf({
      ...EVERYTHING,
      live: 'skipped',
      film: { played: 0, all: 4 },
      phones: false,
      tamil: false,
    })
    expect(lines.filter(({ why }) => why.startsWith('Not tested'))).toHaveLength(4)
  })

  it('never goes below nothing', () => {
    const { lines } = scoreOf({
      ...EVERYTHING,
      bugs: 99,
      risky: ['a', 'b', 'c', 'd', 'e', 'f'],
      covered: { used: 0, all: 0 },
    })
    for (const { points } of lines) expect(points).toBeGreaterThanOrEqual(0)
  })

  it.each<[Partial<Proven>, number]>([
    [{}, 0],
    [{ regression: 'failure' }, 1],
    [{ regression: 'cancelled', compatible: 'skipped' }, 2],
    [{ isHelpMissing: true }, 1],
    [{ isUnplayed: true }, 1],
    [{ design: 'failure' }, 1],
    [{ design: 'skipped' }, 1],
    [{ live: 'failure' }, 1],
    [{ live: 'cancelled' }, 1],
    [{ live: 'skipped', testingPlace: 'missing' }, 0],
    [{ live: 'skipped', testingPlace: 'missing', isLiveNeeded: true }, 1],
    // Nobody knows whether there are keys, or there are and it never began.
    [{ live: 'skipped', testingPlace: 'unknown' }, 1],
    [{ live: 'skipped' }, 1],
    [{ testingPlace: 'unknown' }, 1],
    // Whatever GitHub may answer one day that we never heard of.
    [{ regression: '' }, 1],
  ])('is no release at all when a must fails: %j', (less, many) => {
    expect(whatFailed({ ...EVERYTHING, ...less })).toHaveLength(many)
  })
})

describe('the release that is deployed', () => {
  const one = (tag_name: string, name = tag_name, more: Partial<Release> = {}): Release => ({
    id: 1,
    tag_name,
    name,
    draft: false,
    author: { login: 'github-actions[bot]' },
    assets: [],
    ...more,
  })
  const MAKER = { login: 'github-actions[bot]' }
  /** One that was deployed, or tried. Each time leaves a file, and the last one counts. */
  const went = (tag: string, ...states: State[]) =>
    one(tag, tag, {
      assets: states.map((state, i) => ({ name: stateFile(i + 9, 1, state), url: '', uploader: MAKER })),
    })

  it('is the newest one, when nobody says which', () => {
    const all = [one('v0.9.0'), one('v0.10.0'), went('v0.2.0', 'live')]
    expect(chooseRelease(all, '')).toMatchObject({ release: { tag_name: 'v0.10.0' }, back: null })
  })

  // integrate-it keeps the films of pull requests in a release that the same bot makes.
  it('never takes the one that keeps films for a release of ours', () => {
    const films = one('films', 'Films of pull requests')
    const named = went('films', 'live')
    expect(chooseRelease([films, named, one('v0.1.0')], '')).toMatchObject({
      release: { tag_name: 'v0.1.0' },
      back: null,
    })
    expect(chooseRelease([films], '')).toHaveProperty('why')
    expect(chooseRelease([films, one('v0.1.0')], 'films')).toHaveProperty('why')
    expect(liveOf([named, one('v0.1.0')])).toBeNull()
  })

  it('goes back only past one that was deployed, or tried', () => {
    const all = [one('v0.3.0'), went('v0.2.0', 'live'), one('v0.1.0')]
    expect(chooseRelease(all, 'v0.1.0')).toMatchObject({ back: 'v0.2.0' })
    expect(chooseRelease(all, 'v0.2.0')).toMatchObject({ back: null })
    const failed = [went('v0.3.0', 'failed'), went('v0.2.0', 'live')]
    expect(chooseRelease(failed, 'v0.2.0')).toMatchObject({ back: 'v0.3.0' })
  })

  it.each<[string, Release[], string]>([
    ['nothing was released', [], ''],
    ['it is a branch', [one('v0.1.0')], 'main'],
    ['nobody released that', [one('v0.1.0')], 'v0.2.0'],
    ['a person made it', [one('v0.1.0', 'v0.1.0', { author: { login: 'somebody' } })], 'v0.1.0'],
    ['it is a draft', [one('v0.1.0', 'v0.1.0', { draft: true })], 'v0.1.0'],
  ])('is refused, with the reason, when %s', (_why, all, asked) => {
    const { why } = chooseRelease(all, asked) as { why?: string }
    expect(why).toMatch(/\w+ \w+/)
  })

  it('knows how it went from its files, whatever its title says', () => {
    expect(stateOf(went('v0.2.0', 'live', 'was live', 'failed'))).toBe('failed')
    expect(stateOf(went('v0.2.0', 'failed', 'live'))).toBe('live')
    expect(stateOf(one('v0.2.0', nameOf('v0.2.0', 'live')))).toBeNull()
    const byHand = [{ name: stateFile(1, 1, 'live'), url: '', uploader: { login: 'somebody' } }]
    expect(stateOf(one('v0.2.0', 'v0.2.0', { assets: byHand }))).toBeNull()
  })
})
