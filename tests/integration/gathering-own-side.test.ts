import { expect, it, vi } from 'vitest'
import { closeAccount } from '../support/closing'
import { PASSWORD, setRole } from '../support/circles'
import { addSide, ASKED, gatheredFamily, wordsIn } from '../support/gatherings'
import { must } from '../support/people'

vi.setConfig({ testTimeout: 30_000 })

it('what somebody adds to their own question is neither emailed nor read aloud to themselves', async () => {
  const { world, arjun, paati, threadId } = await gatheredFamily(undefined, { withAi: true })
  world.email.sent.length = 0
  world.ai.calls = []
  must(await addSide(arjun.call, threadId, 'I always wanted to know.'))
  await world.settle()
  expect(world.email.sent).toEqual([])
  expect(world.ai.calls).toEqual([])
  // Whoever asked does hear of a side by somebody else.
  must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  await world.settle()
  expect(world.email.sent).toHaveLength(1)
})

it('a question stays for a side of a side, when all that was between them goes with an account', async () => {
  const { world, arjun, meera, appa, paati, circle, threadId, storyId } = await gatheredFamily()
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const mine = must(await addSide(arjun.call, threadId, 'I always wanted to know.'))
  must(await addSide(paati.call, mine.threadId, 'You never asked me.'))
  must(await appa.call('deleteTurn', { turnId: storyId }))
  must(await closeAccount(arjun.call, { password: PASSWORD }))
  await world.settle()
  expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, 'You never asked me.'])
  expect(world.problems).toEqual([])
})
