import { describe, expect, it } from 'vitest'
import { describeChange } from '../../scripts/release/changes.js'
import { noteOf } from '../../scripts/release/note.js'
import type { Told } from '../../scripts/release/note.js'

const change = (title: string, files: [string, string][], more = {}) =>
  describeChange({ number: 7, title, body: '', author: 'arjun', link: 'https://github.com/a/b/pull/7', files, ...more })

describe('one change', () => {
  it.each([
    [
      'A parent can post for their child',
      [
        ['M', 'shared/src/contract.ts'],
        ['A', 'api/src/core/x.ts'],
      ],
      'new',
      'For families',
    ],
    ['Messages have a minute', [['M', 'api/src/core/x.ts']], 'better', 'For families'],
    ['Fix the wrong day', [['A', 'api/src/core/x.ts']], 'repaired', 'For families'],
    ['A player for every recording', [['A', 'web/src/x.tsx']], 'new', 'On the screen'],
    ['Evals for every AI job', [['A', 'evals/run.js']], 'new', 'What the AI does'],
    [
      'A place for testing',
      [
        ['A', '.github/workflows/x.yml'],
        ['A', 'scripts/x.js'],
      ],
      'new',
      'Running Anvaya',
    ],
    [
      'Say when tests run',
      [
        ['M', 'README.md'],
        ['M', 'tests/x.ts'],
      ],
      'better',
      'Behind the scenes',
    ],
  ] as [string, [string, string][], string, string][])('%s', (title, files, kind, area) => {
    expect(change(title, files)).toMatchObject({ kind, area })
  })

  it('takes what it means for a family from its own words, and no more', () => {
    const body =
      '## What a person can do now\n\nMeera hears the letter again. It costs nothing.\n\n## Spec checks\n\n- 4.2'
    expect(change('x', [], { body }).families).toBe('Meera hears the letter again. It costs nothing.')
    expect(change('x', [], { body: 'nothing of that kind' }).families).toBe('')
    expect(change('x', [], { body: null }).families).toBe('')
  })

  it.each([
    ['db/migrations/0099_x.sql', 'the database'],
    ['api/src/access/can.ts', 'who may see what'],
    ['api/src/core/safety/x.ts', 'what keeps people safe'],
    ['api/src/core/identity/passkeys.ts', 'signing in'],
  ])('is risky at %s', (file, said) => {
    expect(change('x', [['M', file]]).risky).toEqual([said])
  })
})

const told: Told = {
  version: 'v0.2.0',
  last: 'v0.1.0',
  commit: 'a'.repeat(40),
  repository: 'https://github.com/a/b',
  run: 'https://github.com/a/b/actions/runs/1',
  changes: [
    change('A parent can post @everybody', [['A', 'shared/src/x.ts']], {
      body: '## What a person can do now\n@all www.evil.com',
    }),
    change('Fix the clock', [['M', 'web/src/x.ts']]),
  ],
  contract: { broken: [], added: ['me: a new request, GET /v1/me'] },
  migrations: [{ name: '0099_a_title.sql', about: 'What the two people call it.' }],
  film: 'There is no film, and this is why.',
  see: 'The teaser is in front.',
  seenBefore: 'The teaser is in front.',
  settings: ['New, and has to be saved: MADE_UP_KEY'],
  limits: ['Searching'],
  checks: [
    { what: 'Every test', result: 'success', said: '4,000 tests' },
    { what: 'Live test', result: 'skipped', said: 'The keys are not saved' },
  ],
  score: { total: 61, lines: [{ what: 'Film', points: 0, most: 10, why: 'Not tested', raise: 'Film it' }] },
}

describe('the note', () => {
  const note = noteOf(told)

  it('has everything that somebody should know, in this order', () => {
    const headings = [...note.matchAll(/^## (.*)$/gm)].map(([, one]) => one)
    expect(headings).toEqual([
      'What people see',
      'What’s new',
      'See it',
      'Everything since v0.1.0',
      'For the screens',
      'For the database',
      'Settings to save or change',
      'What was checked',
      'How sure we are: 61 of 100',
      'Known limits',
      'After deploying',
      'Going back',
    ])
    const read = note.replaceAll('\\', '')
    for (const said of ['/v1/me', 'What the two people call it', 'MADE_UP_KEY', 'Searching', '4,000 tests', 'Film it'])
      expect(read).toContain(said)
  })

  it('calls nobody, whatever a title says', () => {
    expect(note).not.toMatch(/@\w/)
    expect(note).not.toMatch(/www\.\w/)
    expect(note).toContain('[#7](https://github.com/a/b/pull/7)')
  })

  it('names who made each only when that tells anybody something', () => {
    expect(note).not.toContain('by arjun')
    const another = { ...told, changes: [...told.changes, change('x', [], { author: 'meera' })] }
    expect(noteOf(another)).toContain('by arjun')
  })

  it('warns that going back would take away what repairs the safety of people', () => {
    const last = (changes: Told['changes']) => noteOf({ ...told, changes }).split('## Going back')[1]
    expect(last(told.changes)).not.toContain('Think twice')
    const repair = change('Fix who sees a letter', [['M', 'api/src/access/can.ts']])
    expect(last([...told.changes, repair])).toMatch(/Think twice[^]*Fix who sees a letter/)
    const said = change('A security fix', [['M', 'web/src/x.ts']])
    expect(last([said])).toContain('Think twice')
  })

  it('never shows something that was left out as if it went well', () => {
    expect(note).toMatch(/\| Live test \| not tested \|/)
  })

  it('says it is the first one, and fits into a release however much there is', () => {
    const many = Array.from({ length: 900 }, () => change('b'.repeat(400), [['A', 'shared/src/x.ts']]))
    const first = noteOf({ ...told, last: null, changes: many })
    expect(first).toContain('the first release')
    expect(first.length).toBeLessThan(100_000)
    expect(first).toContain('How sure we are')
  })
})
