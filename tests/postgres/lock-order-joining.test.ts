import { expect, it } from 'vitest'
import { everyPair, meetings } from './support/meetings'

const { meetOne } = meetings()

/** What is shared is looked at too, and open screens are told, so there are many places to stop at. */
it.each(everyPair('acceptInvitation'))('%s and %s never wait for each other', async (one, other) => {
  expect(await meetOne(one, other)).toEqual([])
})
