import { expect, it } from 'vitest'
import { createChildCircles } from '../../web/src/flows/child-circles'
import { createChildren, newChildFrom } from '../../web/src/flows/children'
import { createCircle } from '../../web/src/flows/circle'
import { createMyTag } from '../../web/src/flows/my-tag'
import { createParentRequests } from '../../web/src/flows/parent-requests'
import type { PageState } from '../../web/src/flows/page'
import { createPosting } from '../../web/src/flows/posting'
import { fakeMicrophone, fakeSound } from '../support/flows'
import { startAlone } from '../support/circles'
import { must } from '../support/people'
import { safeFamily } from '../support/safety'

const phone = { put: () => Promise.resolve(true), listen: fakeMicrophone().listen, sound: fakeSound }

function seen<T>(state: PageState<T> | { show: 'stepped_back' }): T {
  if (state.show !== 'ready') throw new Error(`It shows ${state.show}`)
  return (state as { data: T }).data
}

it('what the screens stand on works with the backend, from one parent in one circle to two parents', async () => {
  const { arjun, meera, circle } = await safeFamily()
  const home = circle.id
  const children = createChildren(arjun.call)
  await children.open()
  const begun = newChildFrom(seen(children.now()), home)
  expect(begun).toEqual({ circleId: home, allowedIn: [home] })
  if (!begun) return
  const childId = await children.make({ name: 'Kuttima', ageBand: '4-6', isGuardian: true, ...begun })
  if (!childId) throw new Error('No child was made')

  // As easy as before: one tap, and they can share for the child.
  const shares = async (words: string) => {
    const flow = createPosting({ call: arjun.call, ...phone, start: { circleId: home, childId } })
    await flow.open()
    flow.write(words)
    await flow.send()
    flow.close()
    return flow
  }
  expect((await shares('Her first tooth')).now().show).toBe('shared')
  const page = createCircle({ call: meera.call, circleId: home, everyMs: 60_000 })
  await page.open()
  expect(seen(page.now()).children).toMatchObject([{ id: childId, name: 'Kuttima', parents: [{ name: 'Arjun' }] }])
  page.close()

  const places = createChildCircles(arjun.call, childId)
  await places.open()
  const place = (of = places) => seen(of.now()).places.find(({ circleId }) => circleId === home)
  expect(place()).toMatchObject({ is: 'allowed', amIn: true })
  expect(seen(places.now()).mayAsk.map(({ personId }) => personId)).toContain(meera.id)
  expect(await places.askParent(meera.id)).toBe(true)
  expect(seen(places.now()).other).toMatchObject({ personId: meera.id, hasAgreed: false })
  // Until she has said yes, nothing changes.
  expect(place()).toMatchObject({ is: 'allowed' })

  const requests = createParentRequests(meera.call)
  await requests.open()
  expect(seen(requests.now()).requests).toMatchObject([{ childId, circles: [{ circleId: home }] }])
  expect(await requests.agree(childId, { isGuardian: true, circleIds: [] })).toBe(true)
  expect(seen(requests.now())).toMatchObject({ requests: [], did: { is: 'agreed', name: 'Kuttima' } })

  await places.open()
  expect(place()).toMatchObject({ is: 'waits_for_other', waitsFor: [{ personId: meera.id }] })
  const refused = await shares('Her second tooth')
  expect(refused.now()).toMatchObject({
    ...{ show: 'writing', trouble: 'child_not_allowed' },
    notAllowed: [{ circleId: home, needsMyYes: false, waitsFor: [{ personId: meera.id }] }],
  })

  const hers = createChildCircles(meera.call, childId)
  await hers.open()
  expect(place(hers)).toMatchObject({ is: 'waits_for_me', waitsFor: [] })
  expect(await hers.allow(home)).toBe(true)
  expect(place(hers)).toMatchObject({ is: 'allowed' })
  expect((await shares('Her second tooth')).now().show).toBe('shared')

  // A circle that only she is in: he sees its name, and that his yes is missing.
  const office = must(await startAlone(meera.call, 'Chess club'))
  expect(await hers.allow(office.id)).toBe(true)
  await places.open()
  const chess = seen(places.now()).places.find(({ circleId }) => circleId === office.id)
  expect(chess).toMatchObject({ name: 'Chess club', is: 'waits_for_me', amIn: false })
  expect(await places.allow(office.id)).toBe(true)

  const tag = createMyTag(meera.call, home)
  await tag.open()
  expect(seen(tag.now()).children).toMatchObject([{ id: childId, isMine: true, isKnownHere: true }])
  expect(await tag.say({ of: { kind: 'child', id: childId }, what: 'mum' })).toBe(true)
  expect(seen(tag.now()).tag).toMatchObject({ of: { name: 'Kuttima' }, what: 'mum' })

  // Arjun is a core member too, so he can take it off. Then nobody there is told anything about her.
  await page.open()
  expect(await page.takeOffTag(meera.id)).toBe(false)
  const his = createCircle({ call: arjun.call, circleId: home, everyMs: 60_000 })
  await his.open()
  const tagOfMeera = () => seen(his.now()).circle.members.find(({ id }) => id === meera.id)?.tag
  expect(tagOfMeera()).toMatchObject({ what: 'mum' })
  expect(await his.takeOffTag(meera.id)).toBe(true)
  expect(tagOfMeera()).toBeNull()
  expect(await his.takeOffTag(meera.id)).toBe(false)
  expect(seen(his.now()).tagOff).toEqual({ personId: meera.id, is: 'not_found' })
  page.close()
  his.close()

  await places.stepBack()
  expect(places.now()).toEqual({ show: 'stepped_back', name: 'Kuttima' })
  await children.open()
  expect(seen(children.now()).children).toEqual([])
  await hers.open()
  await hers.stepBack()
  expect(seen(hers.now()).trouble).toBe('last_parent')
}, 60_000)
