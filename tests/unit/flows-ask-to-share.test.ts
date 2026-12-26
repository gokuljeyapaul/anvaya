import { CircleId, PersonId } from '@anvaya/shared'
import type { Sharing } from '@anvaya/shared'
import { expect, it, vi } from 'vitest'
import { createAskToShare } from '../../web/src/flows/ask-to-share'

const FAMILY = CircleId.parse('00000000-0000-4000-8000-000000000001')
const sees = (mark: string): Sharing => ({
  people: [{ personId: PersonId.parse('00000000-0000-4000-8000-000000000002'), name: 'Amma' }],
  hasChild: false,
  isShared: false,
  opensAt: null,
  mark,
})

/** Its own post, where each look gives the next mark, and sharing with one of the old ones is refused. */
function thing({ refuses = [] as string[], mayLook = true } = {}) {
  let looks = 0
  let mustLookAgain = false
  const share = vi.fn((_: CircleId, mark: string | null) => {
    mustLookAgain = mark !== null && refuses.includes(mark)
    return Promise.resolve()
  })
  return {
    share,
    lookAtSharing: () => Promise.resolve(mayLook ? sees(`mark ${String((looks += 1))}`) : null),
    mustLookAgain: () => mustLookAgain,
  }
}

it('shares nothing before they know who would see it', async () => {
  const post = thing()
  const asks = createAskToShare(post)
  await asks.look(FAMILY)
  expect(asks.now()).toEqual({ is: 'share', id: FAMILY, sharing: sees('mark 1') })
  expect(post.share).not.toHaveBeenCalled()
  await asks.yes()
  expect(post.share).toHaveBeenCalledExactlyOnceWith(FAMILY, 'mark 1')
  expect(asks.now()).toBeNull()
})

it('asks once more when somebody has joined since', async () => {
  const post = thing({ refuses: ['mark 1'] })
  const asks = createAskToShare(post)
  await asks.look(FAMILY)
  await asks.yes()
  expect(asks.now()).toMatchObject({ is: 'share', sharing: { mark: 'mark 2' } })
})

it('takes nothing out without a question', async () => {
  const post = thing()
  const asks = createAskToShare(post)
  asks.askToTakeOut(FAMILY)
  expect(asks.now()).toEqual({ is: 'take_out', id: FAMILY })
  expect(post.share).not.toHaveBeenCalled()
  await asks.yes()
  expect(post.share).toHaveBeenCalledExactlyOnceWith(FAMILY, null)
})

it('does nothing after a no, and asks nothing when nobody could look', async () => {
  const post = thing({ mayLook: false })
  const asks = createAskToShare(post)
  await asks.look(FAMILY)
  expect(asks.now()).toBeNull()
  asks.askToTakeOut(FAMILY)
  asks.no()
  await asks.yes()
  expect(post.share).not.toHaveBeenCalled()
})
