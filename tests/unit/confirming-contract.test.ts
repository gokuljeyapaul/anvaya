import { contract, Delivery, ERROR_STATUS, Member } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { expect, it } from 'vitest'

const confirm = () => new Map(Object.entries<Endpoint>(contract)).get('changeRelationship')

it('offers one request for "Yes, that\'s them", "Not them", and changing one\'s mind', () => {
  expect(confirm()).toMatchObject({
    method: 'PATCH',
    path: '/circles/:circleId/members/:personId/relationship',
    access: { who: 'member', action: 'see_circle', thing: 'circle' },
  })
})

it('takes a yes or a no, or what to call them, and nobody to say it for', () => {
  expect(Object.keys(confirm()?.input.shape ?? {}).toSorted()).toEqual(['callName', 'circleId', 'isThem', 'personId'])
  const input = { circleId: crypto.randomUUID(), personId: crypto.randomUUID() }
  expect(confirm()?.input.safeParse({ ...input, isThem: false }).success).toBe(true)
  for (const unclear of [input, { ...input, isThem: null }, { ...input, isThem: 'yes' }]) {
    expect(confirm()?.input.safeParse(unclear).success).toBe(false)
  }
})

it('says who invited a member, and what the one looking has said about them', () => {
  const { invitedBy, confirmed } = Member.shape as Record<string, { safeParse: (value: unknown) => object } | undefined>
  expect(invitedBy?.safeParse(null)).toMatchObject({ success: true })
  for (const said of ['waiting', 'yes', 'no', null]) expect(confirmed?.safeParse(said)).toMatchObject({ success: true })
  expect(confirmed?.safeParse('maybe')).toMatchObject({ success: false })
})

it('tells a writer that a letter waits for them, and why a private one is refused', () => {
  expect(Delivery.shape.status.options).toContain('waits_for_you')
  expect(ERROR_STATUS).toHaveProperty('said_not_them', 409)
})
