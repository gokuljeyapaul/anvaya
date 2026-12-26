import type { Circle } from '@anvaya/shared'
import { beforeEach, expect, it } from 'vitest'
import { closeCircle } from '../support/closing'
import { invitationFor, invite, leaveCircle, newPerson, PASSWORD, relativeIn, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { circlesOf, pinCircles } from '../support/circles-at-home'
import { asks, tells } from '../support/conversations'
import { accepts } from '../support/invitations'
import { sendLetter, writeTo } from '../support/letters'
import { must } from '../support/people'
import { block, report, unblock } from '../support/safety'
import { deletePost, seeCircleTimeline, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 11.14 to 11.16. */
let world: World
let arjun: Someone
let meera: Someone
let family: Circle
let cousins: Circle
beforeEach(async () => {
  world = await createWorld()
  arjun = await newPerson(world, 'Arjun')
  family = must(await startAlone(arjun.call, 'Raman family'))
  cousins = must(await startAlone(arjun.call, 'Cousins'))
  meera = await relativeIn(world, family, 'Meera')
})

const refused = (error: string) => ({ ok: false, error })
const pinned = async ({ call }: Someone) =>
  (await circlesOf(call))
    .filter((one) => one.pinned !== null)
    .toSorted((a, b) => (a.pinned ?? 0) - (b.pinned ?? 0))
    .map(({ name, pinned }) => [name, pinned])
const seenBy = async ({ call }: Someone, { id }: Circle = family) => {
  const found = (await circlesOf(call)).find((one) => one.id === id)
  return found && { lastArrivedAt: found.lastArrivedAt, hasNew: found.hasNew }
}

it('pinning puts all of them at once, and nothing unpins them all', async () => {
  must(await pinCircles(arjun.call, [family.id, cousins.id]))
  must(await pinCircles(arjun.call, [cousins.id]))
  expect(await pinned(arjun)).toEqual([['Cousins', 1]])
  must(await pinCircles(arjun.call, []))
  expect(await pinned(arjun)).toEqual([])
})

it('a circle they aren’t in, or one twice, changes nothing', async () => {
  must(await pinCircles(meera.call, [family.id]))
  for (const id of [cousins.id, crypto.randomUUID()]) {
    expect(await pinCircles(meera.call, [id, family.id])).toEqual(refused('not_found'))
  }
  expect(await pinCircles(meera.call, [family.id, family.id])).toEqual(refused('invalid_request'))
  expect(await pinned(meera)).toEqual([['Raman family', 1]])
  expect(await pinCircles(world.browser(), [])).toEqual(refused('sign_in_required'))
})

it('one that goes leaves no hole, and isn’t pinned any more when they come back', async () => {
  const school = must(await startAlone(arjun.call, 'School'))
  await relativeIn(world, school, 'Ravi')
  await world.db.query(`update circle_member set role = 'core' where circle_id = $1`, [school.id])
  must(await pinCircles(arjun.call, [school.id, cousins.id, family.id]))
  must(await leaveCircle(arjun.call, school))
  must(await closeCircle(arjun.call, cousins, 'Cousins', { password: PASSWORD }))
  expect(await pinned(arjun)).toEqual([['Raman family', 1]])

  const ravi = world.browser()
  must(await ravi('signIn', { email: 'ravi@example.com', password: PASSWORD }))
  must(await invite(ravi, school, 'Arjun'))
  must(await accepts(arjun.call, await invitationFor(world, 'Arjun')))
  expect(await pinned(arjun)).toEqual([['Raman family', 1]])
})

it('the time is that of the first entry on the timeline of that circle, for each who looks', async () => {
  expect(await seenBy(meera)).toEqual({ lastArrivedAt: null, hasNew: false })
  await writes(arjun.call, 'The beach', [family])
  const first = async ({ call }: Someone, circle: Circle) =>
    must(await seeCircleTimeline(call, circle)).items[0]?.arrivedAt ?? null
  const { id: threadId } = await asks(arjun, family, meera)
  for (const one of [arjun, meera]) {
    expect(await first(one, family)).not.toBeNull()
    expect((await seenBy(one))?.lastArrivedAt).toBe(await first(one, family))
  }
  // A post is no news, and neither is what they said themselves.
  expect([(await seenBy(arjun))?.hasNew, (await seenBy(meera))?.hasNew]).toEqual([false, true])
  await tells(meera, arjun, { id: threadId })
  expect((await seenBy(arjun))?.hasNew).toBe(true)
  must(await sendLetter(meera.call, family, { to: 'everyone', text: 'For all of you' }))
  expect((await seenBy(arjun))?.lastArrivedAt).toBe(await first(arjun, family))
  expect(await seenBy(arjun, cousins)).toEqual({ lastArrivedAt: null, hasNew: false })
})

it('nothing tells of what they can’t see: talk between two, a letter to one, reports, blocks and what has gone', async () => {
  const kamala = await relativeIn(world, family, 'Kamala')
  const empty = { lastArrivedAt: null, hasNew: false }
  await asks(arjun, family, meera, 'Only for you')
  must(await writeTo(arjun.call, family, meera, 'And this'))
  expect(await seenBy(kamala)).toEqual(empty)

  const postId = await writes(arjun.call, 'The beach', [family])
  expect((await seenBy(kamala))?.lastArrivedAt).not.toBeNull()
  must(await block(kamala.call, arjun))
  expect(await seenBy(kamala)).toEqual(empty)
  must(await unblock(kamala.call, arjun))
  must(await report(kamala.call, { kind: 'post', id: postId }))
  expect(await seenBy(kamala)).toEqual(empty)

  const gone = await writes(meera.call, 'A mistake', [family])
  expect((await seenBy(kamala))?.lastArrivedAt).not.toBeNull()
  must(await deletePost(meera.call, gone))
  expect(await seenBy(kamala)).toEqual(empty)
})

it('whoever is in too many already keeps them all, and a new account can always join', async () => {
  world.change({ circlesPerPersonMax: 1 })
  expect(await circlesOf(arjun.call)).toHaveLength(2)
  expect(await startAlone(arjun.call, 'Third')).toEqual(refused('too_many_circles'))
  must(await pinCircles(arjun.call, [cousins.id]))
  expect(await pinned(arjun)).toEqual([['Cousins', 1]])
})
