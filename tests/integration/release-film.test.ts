import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { releaseOf } from '../support/releases-on-github'
import { releasesHere, SLOW } from '../support/releasing'

const GIF = Buffer.from('GIF89a made up')
const JPG = Buffer.from([0xff, 0xd8, 0xff, 1])
const MP4 = Buffer.from('....ftyp made up')
const FLOWS = ['begin', 'ask', 'answer', 'listen']
const flow = (id: string, stoppedAt: number | null) => ({
  id,
  stoppedAt,
  steps: [
    { n: 1, name: 'one.go', says: 'Somebody @everybody [taps](x)' },
    { n: 2, name: 'two.go', says: 'And again' },
  ],
})
const HELP = { ...flow('help', null), help: 'lines' }
/** With help as it should be, unless a test says how it is. */
const result = (flows: object[], help: object[] = [HELP]) =>
  JSON.stringify({ version: 1, designs: [{ id: 'app', flows: [...help, ...flows], gaps: [] }] })
const PICTURES = { 'app-ask.gif': GIF, 'app-ask.mp4': MP4, 'app-ask-01.jpg': JPG, 'app-whole.mp4': MP4 }
const AT = 'https://github.com/nishthara/anvaya/releases/download/v0.2.0/'

describe('the film of a release', () => {
  const { release, filmed, LAST } = releasesHere()
  const made = async (known = {}, what = 'release') => {
    const { ran, changes, on, isRed, summary } = await release({ inputs: { what } }, { ...LAST(), ...known })
    expect(isRed, JSON.stringify(ran)).toBe(false)
    const note = gunzipSync(Buffer.from(ran.check?.outputs.note ?? '', 'base64')).toString()
    const files = (on.releases.at(-1)?.assets as { name: string }[]).map(({ name }) => name).toSorted()
    return {
      note,
      files,
      body: String(on.releases.at(-1)?.body),
      changes,
      summary,
      score: Number(ran.check?.outputs.score),
    }
  }

  it(
    'is kept with the release itself, and its moving pictures are in the note',
    async () => {
      await filmed({ 'result.json': result(FLOWS.map((id) => flow(id, null))), ...PICTURES })
      const { note, files, body, changes } = await made()
      expect(body).toBe(note)
      // The owners are told before the film, which can take long. Until it is there, nothing leads to it.
      const [told, film] = ['/issues', '/releases/900/assets'].map((path) =>
        changes.findLastIndex((one) => one.path === path),
      )
      expect(told).toBeLessThan(film ?? -1)
      const early = changes.slice(0, told).map(({ sent }) => JSON.stringify(sent))
      expect(early.join()).not.toContain('/releases/download/')
      expect(files).toEqual([...Object.keys(PICTURES), 'release.json'].toSorted())
      expect(note).toContain(`<img src="${AT}app-ask.gif"`)
      expect(note).toContain(`(${AT}app-whole.mp4)`)
      expect(note).toContain('| 10 of 10 | 4 of 4 flows played to the end |')
      expect(note).not.toMatch(/@\w|\[taps\]\(/)
    },
    SLOW,
  )

  it(
    'counts only as far as it was played',
    async () => {
      await filmed({ 'result.json': result([flow('begin', null), flow('ask', 2)]), 'app-ask.gif': GIF })
      const { note } = await made()
      expect(note).toContain('| 2 of 10 | 1 of 4 flows played to the end |')
      expect(note).toMatch(/\| A film of the app \| partly \|/)
      expect(note).toContain('stopped at step 2')
    },
    SLOW,
  )

  it.each<[string, Record<string, string>, string]>([
    [
      'only the page in front',
      {
        'result.json': result(
          FLOWS.map((id) => ({ ...flow(id, 1), steps: [flow(id, 1).steps[0]] })),
          [{ ...flow('help', 1), steps: [flow('help', 1).steps[0]] }],
        ),
      },
      'no screens yet',
    ],
    ['nothing that can be read', { 'result.json': 'nonsense' }, 'couldn’t be filmed'],
    ['nothing at all', {}, 'couldn’t be filmed'],
  ])(
    'is honestly missing when there is %s, and the release goes on',
    async (_what, files, why) => {
      await filmed(files)
      const { note, files: kept, score } = await made()
      expect(note).toContain('There is no film')
      expect(note).toContain(why)
      expect(note).toMatch(/\| A film of the app \| not tested \|/)
      expect(kept).toEqual(['release.json'])
      expect(score).toBeGreaterThan(0)
    },
    SLOW,
  )

  // Nobody watches that one. It is there to be checked, and by far the most important.
  it(
    'says by itself that help is shown, and counts no points for it',
    async () => {
      await filmed({ 'result.json': result(FLOWS.map((id) => flow(id, null))) })
      const { note } = await made()
      expect(note).toContain('| Help for somebody who isn’t well | went well |')
      expect(note).toContain('4 of 4 flows played to the end')
    },
    SLOW,
  )

  it.each<[string, object[], string]>([
    ['is not shown', [flow('help', null)], '**failed**'],
    ['has no helpline', [{ ...HELP, help: 'words' }], 'partly'],
    // There are screens, so somebody could be there who needs it.
    ['couldn’t be reached', [flow('help', 2)], 'not tested'],
    ['wasn’t tried', [], 'not tested'],
  ])(
    'stops the release when the app could be played and help %s',
    async (_what, help, how) => {
      await filmed({ 'result.json': result([flow('begin', 2)], help) })
      const { isRed, changes, summary } = await release({}, LAST())
      expect([isRed, changes]).toEqual([true, []])
      expect(summary).toMatch(/No release[^#]*- Help for somebody who isn’t well/)
      expect(summary).toContain(`| Help for somebody who isn’t well | ${how} |`)
      expect(summary.includes('🛑 **Help isn’t shown')).toBe(how === '**failed**')
    },
    SLOW,
  )

  it(
    'takes only files with our names that are what they say',
    async () => {
      const files = { 'app-ask.gif': '<script>', 'other.gif': GIF, 'app-ask-01.jpg': JPG }
      await filmed({ 'result.json': result([flow('ask', null)]), ...files })
      const { files: kept, note } = await made()
      expect(kept).toEqual(['app-ask-01.jpg', 'release.json'])
      expect(note).not.toContain('app-ask.gif')
    },
    SLOW,
  )

  it(
    'leaves no dead links when GitHub does not take it, or when nothing is released',
    async () => {
      await filmed({ 'result.json': result(FLOWS.map((id) => flow(id, null))), ...PICTURES })
      const { body, files } = await made({ refusesFilms: true })
      expect(files).toEqual(['release.json'])
      expect(body).not.toContain('/releases/download/')
      expect(body).toContain('couldn’t be kept')
      expect(body).toContain('## Going back')
      const checked = await made({}, 'check only')
      expect(checked.summary).not.toContain('/releases/download/')
      expect(checked.summary).toContain('played to the end')
    },
    SLOW,
  )

  it(
    'is never mixed up with the films of pull requests, which have a release of their own',
    async () => {
      await filmed({})
      const films = releaseOf('films', 'f'.repeat(40), { name: 'films: live', prerelease: true })
      const { changes, note } = await made({ releases: [films, ...LAST().releases] })
      expect(changes[0]?.sent).toMatchObject({ ref: 'refs/tags/v0.2.0' })
      expect(note).toContain('Everything since v0.1.0')
      expect(
        changes.filter(
          ({ path }) => path.startsWith(`/releases/${String(films.id)}/`) || path === `/releases/${String(films.id)}`,
        ),
      ).toEqual([])
    },
    SLOW,
  )
})
