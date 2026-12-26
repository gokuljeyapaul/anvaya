import { expect, it } from 'vitest'
import { CHANGES, meetings } from './support/meetings'
import { TOLD } from './support/writes'

const { meetAll } = meetings()

/**
 * With what is said in a conversation, a post has only its circles, their places and people in common, and both only
 * share those. So neither can ever hold up the other, and such a pair shows nothing.
 */
const OTHERS = Object.fromEntries(Object.entries(CHANGES).filter(([name]) => !TOLD.includes(name)))

it.each(['deletePost', 'changeSamePost'])(
  '%s and every other change never wait for each other',
  async (name) => {
    expect(await meetAll(name, OTHERS)).toEqual({})
  },
  480_000,
)
