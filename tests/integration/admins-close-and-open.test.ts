import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  invitationFor,
  leaveCircle,
  invite,
  membersOf,
  newPerson,
  PASSWORD,
  relativeIn,
  startAlone,
  updateProfile,
} from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { accepts, seesInvitation } from '../support/invitations'
import { must } from '../support/people'
import {
  casesOf,
  dispute,
  disputedPost,
  DOUBTFUL,
  heldPost,
  NOT_FOUND,
  onlyCase,
  openAgain,
  postOf,
  safeFamily,
  seeCase,
  shutDown,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { deletePost, writes } from '../support/timelines'

let family: SafeFamily
let first: Someone
let second: Someone
beforeEach(async () => {
  family = await safeFamily()
  ;({ first, second } = await twoAdmins(family.world))
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const idsIn = async (call: Someone['call'], circle: { id: string }) =>
  (await membersOf(call, circle as never)).map(({ id }) => id).toSorted()

it('a circle opens again with whoever was in it, and nobody else', async () => {
  const { world, arjun, meera, appa, circle } = family
  const diya = await relativeIn(world, circle, 'Diya')
  must(await leaveCircle(diya.call, circle))
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await shutDown(first.call, id, 'circle', 'now'))
  expect(must(await arjun.call('seeCircles', {})).items).toEqual([])
  must(await closeAccount(appa.call, { password: PASSWORD }))
  must(await openAgain(second.call, id, 'circle'))
  expect(await idsIn(arjun.call, circle)).toEqual([arjun.id, meera.id].toSorted())
  expect((await membersOf(arjun.call, circle)).find(({ id }) => id === arjun.id)?.role).toBe('core')
})

it('nobody comes into a closed circle with an invitation from before', async () => {
  const { world, arjun, circle } = family
  must(await invite(arjun.call, circle, 'Ravi'))
  await world.settle()
  const token = await invitationFor(world, 'Ravi')
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await shutDown(first.call, id, 'circle', 'now'))
  const ravi = await newPerson(world, 'Kiran')
  expect(await seesInvitation(ravi.call, token)).toMatchObject({ error: 'link_unusable' })
  expect(await accepts(ravi.call, token)).toMatchObject({ ok: false })
  must(await openAgain(first.call, id, 'circle'))
  must(await seesInvitation(ravi.call, token))
})

it('it stays closed while another case still wants that, and can be opened when the post has gone', async () => {
  const { world, arjun, circle } = family
  const post = await disputedPost(family)
  must(await dispute(arjun.call, postOf(await heldPost(family, `Another ${DOUBTFUL}`))))
  await world.settle()
  const [one, two] = (await casesOf(first.call)).map(({ id }) => id) as string[] as [string, string]
  for (const id of [one, two]) must(await shutDown(first.call, id, 'circle', 'now'))
  must(await deletePost(arjun.call, post))
  must(await openAgain(first.call, one, 'circle'))
  expect(must(await arjun.call('seeCircles', {})).items).toEqual([])
  must(await openAgain(first.call, two, 'circle'))
  expect(must(await arjun.call('seeCircles', {})).items).toMatchObject([{ id: circle.id }])
})

it('taking it out of the circle first saves no circle, and others of theirs stay open', async () => {
  const { arjun, circle } = family
  const other = must(await startAlone(arjun.call, 'School friends'))
  const post = await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await arjun.call('unsharePost', { postId: post, circleId: circle.id }))
  must(await shutDown(first.call, id, 'circle', 'now'))
  expect(must(await arjun.call('seeCircles', {})).items.map((one) => one.id)).toEqual([other.id])
})

it('for good takes two who are admins now', async () => {
  const { world } = family
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  const state = async () => must(await seeCase(second.call, id)).closures[0]?.state
  must(await shutDown(first.call, id, 'account', 'good'))
  world.change({ admins: [second.id] })
  must(await shutDown(second.call, id, 'account', 'good'))
  expect(await state()).toBe('waits_for_the_other_admin')
  world.change({ admins: [first.id, second.id] })
  must(await shutDown(second.call, id, 'account', 'now'))
  expect(await state()).toBe('waits_for_the_other_admin')
  must(await shutDown(first.call, id, 'account', 'good'))
  expect(await state()).toBe('for_good')
})

it('a name closes an account, but no circle', async () => {
  const { world, arjun } = family
  must(await updateProfile(arjun.call, { name: `Arjun ${DOUBTFUL}`, language: 'en-IN', city: null, timeZone: null }))
  await world.settle()
  must(await dispute(arjun.call, { kind: 'person', id: arjun.id }))
  const { id } = await onlyCase(first.call)
  expect(await shutDown(first.call, id, 'circle', 'now')).toEqual(NOT_FOUND)
  must(await shutDown(first.call, id, 'account', 'now'))
  await writes(family.meera.call, 'Good morning', [family.circle])
})
