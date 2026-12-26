import { expect, it } from 'vitest'
import { meetings } from './support/meetings'

const { meetAll } = meetings()

/** Those that lock more than a row or two. The others only share their locks with whatever isn't here. */
it.each(['acceptInvitation', 'removeMember', 'closeCircle'])(
  '%s and every other change never wait for each other',
  async (name) => {
    expect(await meetAll(name)).toEqual({})
  },
  // What is shared is looked at too, and open screens are told, so there are many more places to stop at.
  480_000,
)
