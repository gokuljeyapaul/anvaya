import { describe, expect, it } from 'vitest'
import { applyAnswer, readAnswer } from '../../scripts/integrate/ai/answer'

const lines = (...all: string[]) => all.join('\n')
const FILE = lines('=== FILE web-grey/src/Ask.tsx', 'export const Ask = 1', '=== END')
const edit = (old: string, now: string, path = 'web-grey/src/Ask.tsx') =>
  lines(`=== CHANGE ${path}`, '<<<<<<< SEARCH', old, '=======', now, '>>>>>>> REPLACE', '=== END')

describe('reading what the model answered', () => {
  it('takes whole files, exact replacements, and what the backend lacks', () => {
    const answer = lines('Here it is.', FILE, edit('a', 'b\nc', 'web-grey/src/B.tsx'), '=== NEEDS A bell', '=== DONE')
    expect(readAnswer(answer)).toEqual({
      ok: true,
      files: [{ path: 'web-grey/src/Ask.tsx', content: 'export const Ask = 1\n' }],
      edits: [{ path: 'web-grey/src/B.tsx', parts: [{ old: 'a', now: 'b\nc' }] }],
      needs: ['A bell'],
    })
  })

  it('finds what the backend lacks on the next line too, and leaves out an empty one', () => {
    const answer = readAnswer(lines(FILE, '=== NEEDS', '', 'A bell', '=== NEEDS', '=== DONE'))
    expect(answer).toMatchObject({ ok: true, needs: ['A bell'] })
  })

  it('takes off a fence around a file, and the line ends of Windows', () => {
    const fenced = lines('=== FILE web-grey/src/A.tsx', '```tsx', 'const a = 1', '```', '=== END', '=== DONE')
    expect(readAnswer(fenced.replaceAll('\n', '\r\n'))).toMatchObject({ files: [{ content: 'const a = 1\n' }] })
  })

  it.each([
    ['nothing at all', '', 'DONE'],
    ['only talk', 'I would run npm install.', 'DONE'],
    ['an answer cut off in a file', lines('=== FILE web-grey/src/A.tsx', 'const'), 'END'],
    ['an answer cut off between files', FILE, 'DONE'],
    ['a file in a file', lines('=== FILE a.tsx', '=== FILE b.tsx', '=== END', '=== DONE'), 'END'],
    ['a change without parts', lines('=== CHANGE web-grey/src/A.tsx', 'x', '=== END', '=== DONE'), 'SEARCH'],
    ['a change that is not closed', lines('=== CHANGE a.tsx', '<<<<<<< SEARCH', 'x', '=== END', '=== DONE'), 'SEARCH'],
    ['the same file twice', lines(FILE, FILE, '=== DONE'), 'twice'],
    ['an unknown order', lines('=== RUN npm install', '=== DONE'), 'RUN'],
    ['nothing to do', '=== DONE', 'nothing'],
  ])('refuses %s, and says why', (_name, text, why) => {
    const answer = readAnswer(text)
    expect(answer.ok).toBe(false)
    expect(answer.ok ? '' : answer.problems.join()).toContain(why)
  })
})

describe('putting the answer into the files', () => {
  const files = { 'web-grey/src/Ask.tsx': 'one two two\n' }
  const applied = (text: string) => {
    const answer = readAnswer(lines(text, '=== DONE'))
    if (!answer.ok) throw new Error(answer.problems.join())
    return applyAnswer(answer, files)
  }

  it('replaces what stands there exactly once', () => {
    expect(applied(edit('one', '$& $1'))).toEqual({
      changed: { 'web-grey/src/Ask.tsx': '$& $1 two two\n' },
      problems: [],
    })
  })

  it.each([
    ['is not there', edit('three', 'x'), 'not there'],
    ['is there twice', edit('two', 'x'), 'more than once'],
    ['is in no file', edit('one', 'x', 'web-grey/src/No.tsx'), 'no such file'],
    ['is empty', edit('', 'x'), 'empty'],
    // The names that every object has are no files.
    ['is in a file called constructor', edit('one', 'x', 'constructor'), 'no such file'],
  ])('changes nothing at all when one part %s', (_name, text, why) => {
    const { changed, problems } = applied(lines(FILE.replace('Ask.tsx', 'New.tsx'), text))
    expect(changed).toEqual({})
    expect(problems.join()).toContain(why)
  })
})
