import { describe, expect, it } from 'vitest'
import { designsIn } from '../../scripts/integrate/designs.js'
import { areOwners, isAskedFor, peopleIn, standingOf } from '../../scripts/integrate/who-may.js'

const HOME = 'family/anvaya'
interface Told {
  action?: string
  label?: string
  labels?: string[]
  from?: string | null
  author?: string
  sender?: string
}
/** What GitHub tells a run about a pull request. */
const event = ({ action = 'synchronize', label, labels = ['integrate-it'], from = HOME, ...who }: Told = {}) => ({
  action,
  ...(label === undefined ? {} : { label: { name: label } }),
  sender: { login: who.sender ?? 'meera' },
  pull_request: {
    number: 12,
    user: { login: who.author ?? 'arjun' },
    labels: labels.map((name) => ({ name })),
    head: { repo: from === null ? null : { full_name: from } },
  },
})

describe('whether it was asked for', () => {
  it('is, when the label is put on, or something happens to one that has it', () => {
    expect(isAskedFor(event({ action: 'labeled', label: 'integrate-it' }), HOME)).toBe(true)
    for (const action of ['synchronize', 'reopened', 'ready_for_review']) {
      expect(isAskedFor(event({ action }), HOME)).toBe(true)
    }
  })

  it.each([
    ['no label', { labels: ['web'] }],
    ['a label that only looks like it', { labels: ['integrate-it-later', 'please integrate-it'] }],
    ['another label is put on', { action: 'labeled', label: 'web' }],
    ['a fork', { from: 'stranger/anvaya' }],
    ['a fork that is gone', { from: null }],
    ['a fork with our name in its own', { from: `${HOME}-2` }],
    ['somebody edits its title', { action: 'edited' }],
  ] satisfies [string, Told][])('is not: %s', (_why, told) => {
    expect(isAskedFor(event(told), HOME)).toBe(false)
  })

  it('is not, when GitHub tells nothing we know', () => {
    for (const odd of [null, {}, { pull_request: null }, { action: 'synchronize', pull_request: {} }]) {
      expect(isAskedFor(odd, HOME)).toBe(false)
    }
    expect(isAskedFor(event(), '')).toBe(false)
  })
})

describe('who may', () => {
  const admin = (login: string) => ({ status: 200, body: { permission: 'admin', user: { login, type: 'User' } } })
  const all = (login: string) => Promise.resolve(admin(login))

  it('asks about the author, whoever began this run, and whoever began it again', () => {
    expect(peopleIn(event(), ['ravi', 'nila']).toSorted()).toEqual(['arjun', 'meera', 'nila', 'ravi'])
    expect(peopleIn(event({ sender: 'arjun' }), ['arjun', 'arjun'])).toEqual(['arjun'])
  })

  it('may, when every one of them is an owner at this moment', async () => {
    const asked: string[] = []
    const look = (login: string) => {
      asked.push(login)
      return all(login)
    }
    expect(await areOwners(['arjun', 'meera'], look)).toBe(true)
    expect(asked).toEqual(['arjun', 'meera'])
  })

  it.each(['write', 'maintain', 'triage', 'read', 'none', 'Admin', ''])('may not with "%s"', async (permission) => {
    const look = (login: string) =>
      login === 'arjun' ? all(login) : Promise.resolve({ ...admin(login), body: { ...admin(login).body, permission } })
    expect(await areOwners(['arjun', 'meera'], look)).toBe(false)
  })

  it.each([
    ['GitHub doesn’t know them', { status: 404, body: { message: 'Not Found' } }],
    ['we may not ask', { status: 403, body: admin('meera').body }],
    ['it says nothing', { status: 200, body: null }],
    ['it speaks of somebody else', admin('arjun')],
    ['it is a bot', { status: 200, body: { permission: 'admin', user: { login: 'meera', type: 'Bot' } } }],
  ])('may not when %s', async (_why, answer) => {
    expect(await areOwners(['meera'], () => Promise.resolve(answer))).toBe(false)
  })

  it('knows who works here without being an owner, and tells nobody else apart', async () => {
    const roles: Record<string, string> = { arjun: 'admin', ravi: 'write', nila: 'read', kavya: 'maintain' }
    const look = (login: string) =>
      Promise.resolve({ ...admin(login), body: { ...admin(login).body, permission: roles[login] } })
    expect(await standingOf(['arjun'], look)).toBe('owners')
    for (const people of [['ravi'], ['arjun', 'ravi'], ['ravi', 'arjun']]) {
      expect(await standingOf(people, look), people.join()).toBe('write')
    }
    // Everybody has to belong here, so that nobody else can make it say anything.
    for (const people of [['nila'], ['ravi', 'nila'], ['stranger', 'ravi'], ['ravi', 'dependabot[bot]'], []]) {
      expect(await standingOf(people, look), people.join()).toBe('none')
    }
  })

  it('may not when the question fails, or when there is nobody to ask about', async () => {
    expect(await areOwners(['meera'], () => Promise.reject(new Error('offline')))).toBe(false)
    expect(await areOwners([], all)).toBe(false)
  })

  it.each(['dependabot[bot]', 'github-actions[bot]', '', '../../../user', 'a/b', 'a b', undefined])(
    'never even asks about "%s"',
    async (login) => {
      expect(await areOwners(['arjun', login], all)).toBe(false)
    },
  )
})

describe('which designs', () => {
  const change = (...names: string[]) => names.map((filename) => ({ filename }))

  it('goes by the folders that were touched', () => {
    expect(designsIn(change('web-grey/src/ask.tsx'))).toEqual(['grey'])
    for (const file of ['web/src/screens/ask/Ask.tsx', 'web/src/components/Button.tsx', 'web/src/style.css']) {
      expect(designsIn(change(file)), file).toEqual(['app'])
    }
    expect(designsIn(change('web/src/screens/a.tsx', 'web-grey/index.html'))).toEqual(['grey', 'app'])
    expect(designsIn(change('web-lamp/src/screens/ask.tsx'))).toEqual(['lamp'])
    expect(designsIn(change('web-lamp/src/app.tsx', 'web-grey/src/copy/en.ts'))).toEqual(['grey', 'lamp'])
  })

  it('counts a screen that was moved away', () => {
    expect(designsIn([{ filename: 'docs/old.tsx', previous_filename: 'web-grey/old.tsx' }])).toEqual(['grey'])
  })

  it('finds none in anything else', () => {
    const others = [
      'web/src/api/client.ts',
      'web/src/flows/ask.ts',
      'docs/web-grey/a.md',
      'web-grey-2/a',
      'web-lamp-2/a',
      'api/a.ts',
    ]
    expect(designsIn(change(...others))).toEqual([])
    expect(designsIn([])).toEqual([])
  })
})
