import { expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { mp4 } from '../support/made/mp4'
import { appaIn, ask, arjunStartsACircle, must } from '../support/people'
import { expectProblem } from '../support/problems'
import { answerTo } from '../support/requests'
import { createWorld } from '../support/world'
import { M4A } from '../support/made/voices'

it('a recording that is still being cleaned says so, and is there a moment later', async () => {
  const world = await createWorld({ safetyWaitMs: 20 })
  const { arjun, circle } = await arjunStartsACircle(world)
  const { call: stranger } = await newPerson(world, 'Somebody')
  const { audioId, uploadUrl } = must(await arjun('startUpload', M4A))
  world.upload(uploadUrl, mp4({ brand: 'M4A ', tracks: ['soun'] }))
  let isCleaning = true
  const { promise: isDone, resolve: finish } = later()
  world.files.afterWriting = () => (isCleaning ? isDone : Promise.resolve())

  const question = { kind: 'audio', audioId } as const
  const asked = must(
    await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: false }),
  )
  const [turn] = asked.thread.turns
  if (!turn) throw new Error('There is no question')
  const turnId = turn.id
  await expectProblem(await answerTo(world, arjun, 'play', { turnId }), 409, 'still_working')
  expect(await arjun('play', { turnId })).toEqual({ ok: false, error: 'still_working' })
  // Whoever may not hear it doesn't learn that there is one.
  await expectProblem(await answerTo(world, stranger, 'play', { turnId }), 404, 'not_found')

  isCleaning = false
  finish()
  await world.settle()
  expect(must(await arjun('play', { turnId })).url).toContain('https://')
  expect(world.problems).toEqual([])
})

/** A promise that somebody else keeps. */
function later(): { promise: Promise<void>; resolve: () => void } {
  let keep: (() => void) | undefined
  const promise = new Promise<void>((resolve) => {
    keep = resolve
  })
  return { promise, resolve: () => keep?.() }
}
