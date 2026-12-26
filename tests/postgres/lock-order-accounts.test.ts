import { expect, it } from 'vitest'
import { CHANGES, meetings } from './support/meetings'

const { meetClosing } = meetings()

it.each(Object.entries(CHANGES))(
  '%s and closing the account never wait for each other',
  async (_name, one) => {
    expect(await meetClosing(one)).toEqual([])
  },
  60_000,
)
