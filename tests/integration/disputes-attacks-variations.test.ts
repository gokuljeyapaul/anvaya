import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { send } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks, seeThread } from '../support/conversations'
import { seeLetter, sendLetter } from '../support/letters'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  badPicture,
  casesOf,
  decide,
  dispute,
  DOUBTFUL,
  NOT_FOUND,
  onlyCase,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeReports,
  takeBackReport,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'

/** The first findings once more, with other kinds of things. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })
let family: SafeFamily
let admins: Awaited<ReturnType<typeof twoAdmins>>
beforeEach(async () => {
  family = await safeFamily()
  admins = await twoAdmins(family.world)
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('letting a disputed letter through opens no picture in it that somebody said is about a child (held)', async () => {
  const { world, arjun, meera, appa, circle } = family
  const { postId } = await picturePost(family, 'Mangoes')
  const mediaId = await sends(world, arjun.call, badPicture('Mangoes'), { contentType: 'image/jpeg' })
  const letter = { to: 'everyone' as const, text: `War ${DOUBTFUL}`, mediaIds: [mediaId], sendAs: 'now' as const }
  const { id } = must(await sendLetter(arjun.call, circle, letter))
  await world.settle()
  must(await dispute(arjun.call, { kind: 'letter', id }))
  const disputed = await onlyCase(admins.second.call)
  must(await report(meera.call, postOf(postId), 'child_sexual'))
  await world.settle()

  must(await decide(admins.second.call, disputed.id, 'open'))
  await world.settle()
  expect(await seeLetter(appa.call, id)).toEqual(NOT_FOUND)
  const child = (await casesOf(admins.first.call)).find(({ why }) => why === 'child')
  must(await decide(admins.first.call, child?.id ?? '', 'open'))
  await world.settle()
  // Nothing keeps it closed any more, and an admin has let its words through.
  must(await seeLetter(appa.call, id))
})

it('what an admin said of a question still holds when the asker calls whoever is asked something else', async () => {
  const { world, arjun, meera, circle } = family
  const calls = async (who: Someone, callName: string) =>
    must(await send(arjun.call, 'changeRelationship', { circleId: circle.id, personId: who.id, callName }))
  await calls(meera, 'Meera Chitti')
  const thread = await asks(arjun, circle, meera, 'Who bathed us all in the yard?')
  await world.settle()
  const id = must(await seeThread(arjun.call, thread)).turns[0]?.id ?? ''
  const isOpen = async () => {
    await world.settle()
    return !('check' in (must(await seeThread(arjun.call, thread)).turns[0] ?? {}))
  }
  must(await report(meera.call, { kind: 'turn', id }, 'child_sexual'))
  expect(await isOpen()).toBe(false)
  must(await decide(admins.first.call, (await onlyCase(admins.first.call)).id, 'open'))
  expect(await isOpen()).toBe(true)

  // Not a word of the question changes, and Meera has closed it once already.
  await calls(meera, 'Chitti')
  const [last] = must(await seeReports(meera.call)).items
  must(await takeBackReport(meera.call, last?.id ?? ''))
  must(await report(meera.call, { kind: 'turn', id }, 'child_sexual'))
  expect(await isOpen()).toBe(true)
})
