import { contract, ERROR_STATUS, ErrorBody } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'

const all = Object.entries<Endpoint>(contract)

describe('the contract', () => {
  it('has one endpoint for each method and path', () => {
    const routes = all.map(([, e]) => `${e.method} ${e.path.replaceAll(/:\w+/g, ':id')}`)
    expect(new Set(routes).size).toBe(routes.length)
  })

  it.each(all)('%s declares every path parameter as an input', (_name, e) => {
    const params = [...e.path.matchAll(/:(\w+)/g)].map((match) => match[1])
    expect(Object.keys(e.input.shape)).toEqual(expect.arrayContaining(params))
  })

  it.each(all.filter(([, e]) => e.access.who === 'member'))(
    '%s takes the thing it protects from its path',
    (_name, e) => {
      if (e.access.who !== 'member') throw new Error('filtered above')
      expect(e.path).toContain(`:${e.access.param}`)
    },
  )

  it('lets only these through without an account or a link', () => {
    const open = all.filter(([, e]) => e.access.who === 'anyone').map(([name]) => name)
    expect(open.toSorted()).toEqual([
      'declineInvitation',
      'finishGoogle',
      'finishPasskeyAccount',
      'finishPasskeyJoin',
      'finishPasskeySignIn',
      'finishPasswordReset',
      'finishRecovery',
      'join',
      'requestPasswordReset',
      'seeInvitation',
      'signIn',
      'signUp',
      'startGoogle',
      'startPasskeyAccount',
      'startPasskeyJoin',
      'startPasskeySignIn',
      'startRecovery',
    ])
  })

  it('gives a link holder one question to see and one to answer, and nothing else', () => {
    const link = all.filter(([, e]) => e.access.who === 'link_holder').map(([name]) => name)
    expect(link.toSorted()).toEqual(['answer', 'seeQuestion', 'startAnswerUpload'])
  })

  it('accepts a used link only for asking whether the story arrived', () => {
    const evenIfUsed = all.filter(([, e]) => e.access.who === 'link_holder' && e.access.evenIfUsed)
    expect(evenIfUsed.map(([name]) => name)).toEqual(['answer'])
  })

  it.each([
    ['seeProfile', 'GET', '/me', { who: 'signed_in' }],
    ['updateProfile', 'PUT', '/me', { who: 'signed_in' }],
    ['setRole', 'PUT', '/circles/:circleId/members/:personId/role', { who: 'member', action: 'set_role' }],
    ['leaveCircle', 'DELETE', '/circles/:circleId/membership', { who: 'member', action: 'see_circle' }],
  ])('offers %s at %s %s', (name, method, path, access) => {
    expect(new Map(all).get(name)).toMatchObject({ method, path, access })
  })

  it('says why a circle cannot change, as a conflict and not a mistake', () => {
    const conflict = { circle_full: 409, core_full: 409, last_core_member: 409, must_join_first: 409 }
    expect(ERROR_STATUS).toMatchObject(conflict)
  })

  it('has a readable body for every error', () => {
    for (const [code, status] of Object.entries(ERROR_STATUS)) {
      expect(ErrorBody.safeParse({ type: 'about:blank', title: 'Words', status, code }).success, code).toBe(true)
    }
  })
})
