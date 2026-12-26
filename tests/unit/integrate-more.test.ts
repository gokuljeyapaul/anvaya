import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readTried } from '../../scripts/integrate/ai/tried.js'
import { compare } from '../../scripts/integrate/both.js'
import { commentText } from '../../scripts/integrate/comment.js'
import { FLOWS } from '../../scripts/integrate/flows.js'
import { isDrawnIn, MORE, moreUntil, placeInFilm } from '../../scripts/integrate/more-flows.js'
import { codeOf } from '../../scripts/integrate/tour/addresses.js'
import { readResult } from '../../scripts/integrate/untrusted.js'
import { flow, result, step } from '../support/integrate'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
const made = (flows: object[], names: string[] = []) =>
  commentText({
    result: readResult(JSON.stringify(result({ flows }))),
    designs: ['grey'],
    commit: 'abcdef0123456789',
    runUrl: 'https://github.test/runs/7',
    pictures: new Map(names.map((name) => [name, `https://github.test/films/${name}`])),
    issues: [],
    note: '',
  })
const stopped = (id: string, n: number) =>
  flow({ id, stoppedAt: n, steps: Array.from({ length: n }, (_, i) => step(i + 1)) })

describe('the stories that a design may have', () => {
  it('have plain words, and step names that designers can look up', async () => {
    expect(MORE.map(({ id }) => id)).toEqual(['child', 'gathering', 'voice', 'memory'])
    const docs = await readFile('docs/FRONTEND.md', 'utf8')
    for (const { id, title, steps, of } of MORE) {
      expect(id).toMatch(/^[a-z]{1,20}$/)
      expect(title.length).toBeGreaterThan(5)
      expect(steps.length).toBeLessThanOrEqual(20)
      expect(steps.map(({ name }) => name)).toContain(of)
      for (const { name, says } of steps) {
        expect(name).toMatch(/^[a-z-]+\.[a-z-]+$/)
        expect(says.length).toBeLessThanOrEqual(80)
        expect(docs, name).toContain(`\`${name}\``)
      }
    }
  })

  it('are only "not there yet" in the comment, in one quiet line', () => {
    const lines = made([flow(), stopped('memory', 1), stopped('voice', 1)]).split('\n')
    expect(lines.filter((line) => line.includes('there yet'))).toEqual([
      '- ▫️ Not there yet: **Arjun changes his mind**, **Appa lends his voice**',
    ])
    expect(lines.join('\n')).not.toMatch(/⏸️|stopped at step/)
  })

  it('say which step is waited for when a part of it is there', () => {
    expect(made([flow(), stopped('voice', 3)])).toContain(
      'Not there yet: **Appa lends his voice** (it waits for `ask.who`)',
    )
  })

  it('are shown like the others once they are there', () => {
    const text = made([flow(), flow({ id: 'gathering' })], ['grey-gathering.gif', 'grey-gathering.mp4'])
    expect(text).toMatch(/✅ \*\*\[Everybody remembers it differently\]\(.*played to the end/)
    expect(text).toContain('<img src="https://github.test/films/grey-gathering.gif"')
    expect(text).not.toContain('Not there yet')
  })

  it('are not among the names that a design without any has to put on', () => {
    const text = made([...FLOWS.map(({ id }) => stopped(id, 1)), ...MORE.map(({ id }) => stopped(id, 1))])
    expect(text).toContain('no step names yet')
    expect(text).not.toMatch(/memory\.open|voice\.lend/)
  })

  it('say nothing against a design when the two backends are compared', () => {
    const of = (more: number | null, ask: number | null = null) => ({
      ...{ flows: [flow({ id: 'ask', stoppedAt: ask }), flow({ id: 'voice', stoppedAt: more })], gaps: [], error: '' },
    })
    const alone = { flows: [flow({ id: 'ask' })], gaps: [], error: '' }
    expect(compare(of(1), of(1))).toMatchObject({ verdict: 'not-needed', flows: [{ id: 'ask' }] })
    expect(compare(of(null), alone)).toMatchObject({ verdict: 'not-needed', flows: [{ id: 'ask' }] })
    // But it does count when only one of them can do it.
    expect(compare(of(1), of(null)).verdict).toBe('needed')
    expect(compare(of(null), of(1)).verdict).toBe('breaks')
  })

  it('are nothing a model is asked to build', () => {
    const steps = FLOWS.find(({ id }) => id === 'begin')?.steps.map(({ name }, i) => step(i + 1, { name })) ?? []
    const tried = readTried({
      design: 'grey',
      code: 'circle.start',
      result: JSON.stringify(result({ flows: [flow({ id: 'begin', steps }), stopped('memory', 1)] })),
      errors: null,
      checked: '{"problems":[]}',
    })
    expect(tried).toMatchObject({ ok: true, flows: [{ name: 'A family begins' }], problems: [] })
  })

  it('are looked for in what was built, so that a design without them costs no time', async () => {
    const folder = await newFolder()
    await mkdir(join(folder, 'assets'))
    await writeFile(join(folder, 'index.html'), '<p>memory.open</p>')
    await writeFile(join(folder, 'assets/app.js'), 'x({"data-step":"voice.lend"})')
    const code = await codeOf(folder)
    expect(MORE.map((one) => isDrawnIn(code, one))).toEqual([false, false, true, false])
  })

  it('are played from the one that matters most, which still ends the whole film', () => {
    const played = ['begin', 'ask', 'answer', 'listen', 'child', 'gathering', 'memory']
    const shown = played.toSorted((one, other) => placeInFilm(one) - placeInFilm(other))
    expect(shown).toEqual(['begin', 'ask', 'answer', 'listen', 'memory', 'gathering', 'child'])
  })

  it('leave time for the flows of the next design', () => {
    expect(moreUntil(600_000, 0)).toBe(600_000)
    expect(moreUntil(600_000, 1)).toBeLessThan(500_000)
  })
})
