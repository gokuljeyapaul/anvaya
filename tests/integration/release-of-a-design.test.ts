import { gunzipSync } from 'node:zlib'
import { beforeEach, describe, expect, it } from 'vitest'
import { FLOWS } from '../../scripts/integrate/flows.js'
import { releasesHere, SLOW } from '../support/releasing'

const played = (design: string, stopped: string[] = [], help = 'lines') =>
  JSON.stringify({
    version: 1,
    designs: [
      {
        id: design,
        gaps: [],
        flows: FLOWS.map(({ id }) => ({
          ...{ id, stoppedAt: stopped.includes(id) ? 2 : null, ...(id === 'help' && { help }) },
          steps: [1, 2].map((n) => ({ n, name: `${id}.${String(n)}`, says: 'Somebody taps' })),
        })),
      },
    ],
  })

describe('a release follows online.json', () => {
  const { release, filmed, chooses, history, LAST } = releasesHere()
  beforeEach(() => filmed({ 'result.json': played('lamp') }))
  const noteOf = (ran: Awaited<ReturnType<typeof release>>['ran']) =>
    gunzipSync(Buffer.from(ran.check?.outputs.note ?? '', 'base64')).toString()

  it(
    'films the chosen design, and says what people will see, and what going back brings back',
    async () => {
      await chooses('lamp', 'design')
      const { ran, isRed, summary } = await release({}, LAST())
      expect(isRed, summary).toBe(false)
      expect(ran.begin?.outputs.design).toBe('lamp')
      const note = noteOf(ran)
      expect(note).toContain('4 of 4 flows played to the end')
      expect(note).toMatch(/## What people see\n\nThe lamp design, right at the front page/)
      expect(note.split('## Going back')[1]).toMatch(/teaser.*app’s own design/)
    },
    SLOW,
  )

  it(
    'counts no film of another design',
    async () => {
      await chooses('app', 'teaser')
      const { ran, isRed } = await release({}, LAST())
      expect([isRed, ran.begin?.outputs.design]).toEqual([false, 'app'])
      expect(noteOf(ran)).toContain('There is no film')
      expect(noteOf(ran)).toMatch(/## What people see\n\nThe teaser is in front/)
    },
    SLOW,
  )

  it.each<[string, string]>([
    ['nothing could be filmed', 'nonsense'],
    ['a flow wasn’t played to its end', played('lamp', ['answer'])],
    ['no helpline is shown', played('lamp', [], 'words')],
    ['another design was filmed', played('app')],
  ])(
    'never puts a design in front when %s. Behind the teaser, only the helplines stop it',
    async (what, result) => {
      await filmed({ 'result.json': result })
      await chooses('lamp', 'design')
      const refused = await release({}, LAST())
      expect([refused.isRed, refused.changes]).toEqual([true, []])
      expect(refused.summary).toMatch(/No release/)
      await chooses('lamp', 'teaser')
      expect((await release({}, LAST())).isRed).toBe(what.includes('helpline'))
    },
    SLOW,
  )

  it.each([
    ['grey', 'design', /“grey”.*app or lamp/],
    ['app', 'neither', /teaser or design/],
  ])(
    'stops at once when it says %s and %s',
    async (design, front, why) => {
      await chooses(design, front)
      const { ran, changes, summary } = await release({}, LAST())
      expect([ran.begin?.code, changes]).toEqual([1, []])
      expect(summary).toMatch(why)
    },
    SLOW,
  )

  it(
    'names a change of the screens that people get, and not one of another design',
    async () => {
      const at = await history().merges(21, 'A warmer light', { 'web-lamp/src/light.css': 'a{}' })
      const areaIn = async (design: string) => {
        await chooses(design, 'teaser')
        const { summary } = await release({ sha: at }, LAST())
        return /### ([^\n]+)\n\n\*\*New\*\*\n\n(?:- [^\n]*\n)*?- A warmer light/.exec(summary)?.[1]
      }
      expect(await areaIn('lamp')).toBe('On the screen')
      expect(await areaIn('app')).not.toBe('On the screen')
    },
    SLOW,
  )
})
