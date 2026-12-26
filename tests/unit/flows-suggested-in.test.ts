import { expect, it } from 'vitest'
import { createSuggestedIn } from '../../web/src/flows/suggested-in'
import type { Call } from '../../web/src/api/client'
import { no, scripted, yes } from '../support/flows'

const CIRCLES = yes({ items: [{ id: 'chess' }, { id: 'family' }], next: null })

/** Whoever invited them to the family suggested something. */
function asksFrom(answers: object) {
  const { call } = scripted(answers)
  const asks = (name: string, input: { circleId?: string }) => {
    if (name !== 'seeMyTag') return call(name as never, input as never)
    return Promise.resolve(
      yes({ tag: null, suggested: input.circleId === 'family' ? { id: 't', words: 'Chotu' } : null }),
    )
  }
  return createSuggestedIn(asks as unknown as Call)
}

it('says where somebody suggested who they are, once they have joined', async () => {
  const flow = asksFrom({ seeCircles: CIRCLES })
  expect(flow.now()).toEqual({ show: 'loading' })
  await flow.open()
  expect(flow.now()).toEqual({ show: 'known', circleId: 'family' })
})

it.each([
  ['nobody did', { seeCircles: yes({ items: [{ id: 'chess' }], next: null }) }],
  ['we can’t find out', { seeCircles: no('offline') }],
])('holds nobody up when %s', async (_, answers) => {
  const flow = asksFrom(answers)
  await flow.open()
  expect(flow.now()).toEqual({ show: 'known', circleId: null })
})
