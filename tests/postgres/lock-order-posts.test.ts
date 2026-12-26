import { expect, it } from 'vitest'
import { everyPair, meetings } from './support/meetings'
import { TOLD } from './support/writes'

const { meetOne } = meetings()

/**
 * With what is said in a conversation, a post has only its circles, their places and people in common, and both only
 * share those. So neither can ever hold up the other, and such a pair shows nothing.
 */
const PAIRS = everyPair('deletePost', 'changeSamePost').filter(([, other]) => !TOLD.includes(other))

it.each(PAIRS)('%s and %s never wait for each other', async (one, other) => {
  expect(await meetOne(one, other)).toEqual([])
})
