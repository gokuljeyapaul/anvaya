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
  ['seeChildren', 'GET', '/me/children', { who: 'signed_in' }],
  ['createChild', 'POST', '/circles/:circleId/children', { who: 'member', action: 'add_child', thing: 'circle' }],
  ['seeChild', 'GET', '/children/:childId', looksAfter],
  ['updateChild', 'PUT', '/children/:childId', looksAfter],
  ['removeChild', 'DELETE', '/children/:childId', looksAfter],
  ['previewForChild', 'GET', '/children/:childId/preview', looksAfter],
  ['seeShelf', 'GET', '/children/:childId/stories', looksAfter],
  ['putOnShelf', 'PUT', '/children/:childId/stories/:turnId', looksAfter],
  ['takeOffShelf', 'DELETE', '/children/:childId/stories/:turnId', looksAfter],
  ['openChildView', 'POST', '/children/:childId/view', looksAfter],
  ['seeChildView', 'GET', '/child-view', inView],
  ['seeChildStory', 'GET', '/child-view/stories/:turnId', inView],
  ['startLeavingChildView', 'POST', '/child-view/exit/options', inView],
  ['leaveChildView', 'POST', '/child-view/exit', inView],
])('offers %s as %s %s', (name, method, path, access) => {
  expect(all.get(name)).toMatchObject({ method, path, access })
})

it('lets a child do four things, and no more', () => {
  const theirs = [...all].filter(([, { access }]) => (access.who as string) === 'child_view').map(([name]) => name)
  expect(theirs.toSorted()).toEqual(['leaveChildView', 'seeChildStory', 'seeChildView', 'startLeavingChildView'])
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

  it('is the name and the shelf, and never a count or what comes next', () => {
    const view = { name: 'Kuttima', stories: [story] }
    const more = { ...view, ...extras, stories: [{ ...story, ...extras, isNew: true }] }
    expect(shown('seeChildView', more)).toEqual(view)
  })

  it('is one story, with nothing after it', () => {
    expect(shown('seeChildStory', { ...story, ...heard, ...extras })).toEqual({ ...story, ...heard })
  })
})
