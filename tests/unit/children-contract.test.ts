import { contract, ERROR_STATUS } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { AGE_BANDS, KAVYA } from '../support/children'

const all = new Map(Object.entries<Endpoint>(contract))
const ID = crypto.randomUUID()
const looksAfter = { who: 'member', action: 'look_after', thing: 'child' }
const inView = { who: 'child_view' }

/** What the contract makes of an input, or null when it refuses it. */
function read(name: string, input: object): unknown {
  expect([...all.keys()], 'the contract').toContain(name)
  return all.get(name)?.input.safeParse(input).data ?? null
}

it.each([
  ['seeChildren', 'GET', '/children', { who: 'signed_in' }],
  ['createChild', 'POST', '/children', { who: 'member', action: 'add_child', thing: 'circle' }],
  ['seeChild', 'GET', '/children/:childId', looksAfter],
  ['updateChild', 'PUT', '/children/:childId', looksAfter],
  ['removeChild', 'DELETE', '/children/:childId', looksAfter],
  ['previewForChild', 'POST', '/children/:childId/previews', looksAfter],
  ['seeShelf', 'GET', '/children/:childId/stories', looksAfter],
  ['putOnShelf', 'PUT', '/children/:childId/stories/:turnId', looksAfter],
  ['takeOffShelf', 'DELETE', '/children/:childId/stories/:turnId', looksAfter],
  ['openChildView', 'POST', '/child-sessions', looksAfter],
  ['seeChildPhones', 'GET', '/children/:childId/sessions', looksAfter],
  ['endChildViews', 'DELETE', '/children/:childId/sessions', looksAfter],
  ['seeChildView', 'GET', '/child-sessions/current', inView],
  ['seeChildStories', 'GET', '/child-sessions/current/stories', inView],
  ['seeChildStory', 'GET', '/child-sessions/current/stories/:turnId', inView],
  ['startLeavingChildView', 'POST', '/child-sessions/current/closure/options', inView],
  ['leaveChildView', 'POST', '/child-sessions/current/closure', inView],
])('offers %s as %s %s', (name, method, path, access) => {
  expect(all.get(name)).toMatchObject({ method, path, access })
})

it('lets a child do five things, and no more', () => {
  const theirs = [...all].filter(([, { access }]) => (access.who as string) === 'child_view').map(([name]) => name)
  expect(theirs.toSorted()).toEqual([
    'leaveChildView',
    'seeChildStories',
    'seeChildStory',
    'seeChildView',
    'startLeavingChildView',
  ])
})

describe('handing the phone over', () => {
  it.each(['10_minutes', '20_minutes', '30_minutes', 'no_limit'])('may say for how long: %s', (timeLimit) => {
    expect(read('openChildView', { childId: ID, timeLimit })).toEqual({ childId: ID, timeLimit })
  })

  it('works as before for a page that knows no time limit, and takes no other', () => {
    expect(read('openChildView', { childId: ID })).toEqual({ childId: ID })
    for (const timeLimit of ['600_minutes', 10, null, '']) {
      expect(read('openChildView', { childId: ID, timeLimit })).toBeNull()
    }
  })
})

it('says why something is refused', () => {
  const why = { child_view_open: 403, not_for_children: 409, look_again: 409, way_in_needed: 409 }
  expect(ERROR_STATUS).toMatchObject(why)
})

describe('a profile', () => {
  it.each(AGE_BANDS)('has a nickname and an age group: %s', (ageBand) => {
    expect(read('createChild', { circleId: ID, ...KAVYA, ageBand })).toEqual({ circleId: ID, ...KAVYA, ageBand })
  })

  it('drops whatever else is sent, before anything can keep it', () => {
    const more = { birthday: '2020-05-14', email: 'k@example.com', pictureId: ID, language: 'ta-IN', password: 'x' }
    expect(read('createChild', { circleId: ID, ...KAVYA, ...more })).toEqual({ circleId: ID, ...KAVYA })
  })

  it.each([
    ['nobody said they are the guardian', { iAmTheirGuardian: undefined }],
    ['somebody said they are not', { iAmTheirGuardian: false }],
    ['it has a real age', { ageBand: '6' }],
    ['it has no name', { name: ' ' }],
  ])('is refused when %s', (_why, wrong) => {
    expect(read('createChild', { circleId: ID, ...KAVYA, ...wrong })).toBeNull()
  })
})

describe('what the child’s phone gets', () => {
  const story = { turnId: ID, title: 'The tooth tree', from: 'Appa' }
  const heard = { url: 'https://storage.test/a', expiresAt: '2026-12-25T10:00:00.000Z', scenes: [] }
  const extras = { next: ID, count: 3, lastSeen: 'today', question: 'Did you cry?', transcript: 'a', circleId: ID }
  const shown = (name: string, answer: object) => {
    expect([...all.keys()], 'the contract').toContain(name)
    return all.get(name)?.output.safeParse(answer).data
  }

  it('is a name, and nothing more about them', () => {
    const more = { name: 'Kuttima', ...extras, id: ID, ageBand: '4-6', guardianId: ID }
    expect(shown('seeChildView', more)).toEqual({ name: 'Kuttima' })
  })

  it('is also how many seconds are left, and never a time of day, because the clock of a phone can be wrong', () => {
    const more = { name: 'Kuttima', secondsLeft: 600, endsAt: '2026-12-26T10:00:00.000Z', timeLimit: '10_minutes' }
    expect(shown('seeChildView', more)).toEqual({ name: 'Kuttima', secondsLeft: 600 })
  })

  it('is the shelf, and never a count, or what is new', () => {
    const more = { ...extras, items: [{ ...story, ...extras, isNew: true }], next: null }
    expect(shown('seeChildStories', more)).toEqual({ items: [story], next: null })
  })

  it('is one story, with nothing after it', () => {
    expect(shown('seeChildStory', { ...story, ...heard, ...extras })).toEqual({ ...story, ...heard })
  })
})
