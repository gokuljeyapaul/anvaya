import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  coreOf,
  invitationFor,
  invite,
  leaveCircle,
  membersOf,
  relativeIn,
  seeProfile,
  setRole,
  startAlone,
  updateProfile,
} from '../support/circles'
import {
  ARJUN,
  appaIn,
  appaJoins,
  appaTellsAStory,
  arjunStartsACircle,
  ask,
  must,
  QUESTION,
  storyIn,
} from '../support/people'
import { createWorld } from '../support/world'
import type { World, WorldOptions } from '../support/world'
import { accepts } from '../support/invitations'
import { circlesOf, pinCircles } from '../support/circles-at-home'
import { atHome, hearsThread } from '../support/home'
import { BAD } from '../support/safety'
import { seeCircleTimeline, writes } from '../support/timelines'

const HIDDEN = { ok: false, error: 'not_found' }
const refusedAs = (error: string) => ({ ok: false, error })

describe('11. Circles and profiles', () => {
  let world: World
  const open = async (options?: WorldOptions) => {
    world = await createWorld(options)
  }

  beforeEach(() => open())
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('11.1 A circle holds up to 15 people, and up to 5 of them can be core members. Both numbers are settings.', async () => {
    // Appa has no login, and still takes a place.
    await open({ circlePeopleMax: 4, circleCoreMax: 2 })
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    must(await invite(arjun, circle, 'Kamala'))
    const kamala = await relativeIn(world, circle, 'Kamala')
    expect(await invite(arjun, circle, 'Diya')).toEqual(refusedAs('circle_full'))

    must(await setRole(arjun, circle, meera.id, 'core'))
    expect(await setRole(arjun, circle, kamala.id, 'core')).toEqual(refusedAs('core_full'))
    expect(await coreOf(arjun, circle)).toEqual(['Arjun', 'Meera'])
  })

  it('11.2 One person can belong to many circles, and be a core member of several.', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const alone = must(await startAlone(arjun, 'Berlin friends'))
    const theirs = await relativeIn(world, circle, 'Meera')
    const hers = must(await startAlone(theirs.call, "Meera's side"))
    must(await invite(theirs.call, hers, 'Arjun'))
    must(await accepts(arjun, await invitationFor(world, 'Arjun')))

    const { circles } = must(await atHome(arjun))
    const roles = circles.map(({ name, members }) => [name, members.find((one) => one.name === 'Arjun')?.role])
    expect(roles).toEqual([
      ['Raman family', 'core'],
      ['Berlin friends', 'core'],
      ["Meera's side", 'member'],
    ])
    expect(alone.members).toEqual([expect.objectContaining({ name: 'Arjun', role: 'core', joined: true })])
  })

  it('11.3 A circle always keeps at least one core member.', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    const me = must(await atHome(arjun)).me.id
    const last = refusedAs('last_core_member')

    expect(await leaveCircle(arjun, circle)).toEqual(last)
    expect(await setRole(arjun, circle, me, 'member')).toEqual(last)
    expect(await arjun('removeMember', { circleId: circle.id, personId: me })).toEqual(last)
    expect(await coreOf(arjun, circle)).toEqual(['Arjun'])

    must(await setRole(arjun, circle, meera.id, 'core'))
    must(await leaveCircle(arjun, circle))
    expect(await arjun('seeCircle', { circleId: circle.id })).toEqual(HIDDEN)
    expect(await coreOf(meera.call, circle)).toEqual(['Meera'])
    expect(await leaveCircle(meera.call, circle)).toEqual(last)
  })

  // The picture has its own tests, in profile-pictures.test.ts.
  it('11.4 Everyone has one profile: name, language, city and time zone, plus a picture if they like. The city is typed in, never taken from their phone.', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    expect(must(await seeProfile(arjun))).toMatchObject({ name: 'Arjun', city: null, timeZone: null })

    const mine = {
      name: 'Arjun Raman',
      language: 'ta-IN',
      city: { name: 'Berlin', country: 'DE' },
      timeZone: 'Europe/Berlin',
    }
    expect(must(await updateProfile(arjun, mine))).toMatchObject(mine)
    expect(must(await seeProfile(arjun))).toMatchObject(mine)

    // His family sees the city. When he is awake is his own business.
    const seen = (await membersOf(meera.call, circle)).find(({ name }) => name === mine.name)
    expect(seen).toMatchObject({ language: 'ta-IN', city: mine.city })
    expect(JSON.stringify(seen)).not.toMatch(/Europe|timeZone|@/)
  })

  it('11.5 Being in two circles never shows one circle to the other.', async () => {
    const asked = await appaTellsAStory(world)
    const meera = await relativeIn(world, asked.circle, 'Meera')
    must(await setRole(asked.arjun, asked.circle, meera.id, 'core'))
    const hers = must(await startAlone(meera.call, 'Lakeside cousins'))
    const kavya = await relativeIn(world, hers, 'Kavya')

    const everything = JSON.stringify([
      await atHome(kavya.call),
      await kavya.call('seeCircle', { circleId: hers.id }),
      await atHome(asked.arjun),
      await asked.arjun('seeCircle', { circleId: asked.circle.id }),
    ])
    expect(everything.match(/Lakeside cousins/g)).toHaveLength(2)
    expect(JSON.stringify(await atHome(kavya.call))).not.toMatch(/Raman|Arjun/)
    expect(JSON.stringify(await atHome(asked.arjun))).not.toMatch(/Lakeside|Kavya/)
    const story = await storyIn(asked)
    for (const refusal of [
      await kavya.call('seeCircle', { circleId: asked.circle.id }),
      await kavya.call('play', { turnId: story.id }),
      await asked.arjun('seeCircle', { circleId: hers.id }),
    ]) {
      expect(refusal).toEqual(HIDDEN)
    }
  })

  it("11.6 When asking a question, a core member chooses whether it can be answered from a private link without joining. If they don't choose it, the person must join first.", async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION }
    const links = async () => (await world.db.query('select 1 from link')).rows.length

    const mustJoin = must(await ask(arjun, { ...question, withoutJoining: false }))
    expect(mustJoin).toMatchObject({ linkUrl: `https://anvaya.test/threads/${mustJoin.thread.id}`, expiresAt: null })
    expect(await links()).toBe(0)
    expect(await world.browser()('seeThread', { threadId: mustJoin.thread.id })).toEqual(refusedAs('sign_in_required'))

    const linked = must(await ask(arjun, { ...question, withoutJoining: true }))
    expect(await links()).toBe(1)
    must(await world.browser(linked.linkUrl)('seeQuestion', {}))

    const appa = await appaJoins(world, { ...mustJoin, arjun, circle })
    const said = { kind: 'text', text: 'You swallowed a tooth.' } as const
    expect(must(await appa('reply', { threadId: mustJoin.thread.id, said })).kind).toBe('story')
  })

  it('11.14 Somebody can pin up to 3 of their circles, in an order of their own. It is the same on every phone, and nobody else sees it.', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    const others = []
    for (const name of ['Cousins', 'Berlin', 'School']) others.push(must(await startAlone(arjun, name)))
    const [cousins, berlin, school] = others.map(({ id }) => id)
    must(await pinCircles(arjun, [berlin, circle.id, cousins]))
    const pins = async (call = arjun) => (await circlesOf(call)).map(({ name, pinned }) => [name, pinned])
    const now = [
      ['Raman family', 2],
      ['Cousins', 3],
      ['Berlin', 1],
      ['School', null],
    ]
    expect(await pins()).toEqual(now)
    const otherPhone = world.browser()
    must(await otherPhone('signIn', { email: ARJUN.email, password: ARJUN.password }))
    expect(await pins(otherPhone)).toEqual(now)
    expect(await pins(meera.call)).toEqual([['Raman family', null]])
    expect(await pinCircles(arjun, [berlin, circle.id, cousins, school])).toEqual(refusedAs('invalid_request'))
    expect(await pins()).toEqual(now)
  })

  it('11.15 For each of their circles they are told when something last arrived there, and whether something there is new for them. What they can’t see changes neither, not even the time.', async () => {
    const asked = await appaTellsAStory(world)
    const { arjun, circle } = asked
    const meera = await relativeIn(world, circle, 'Meera')
    const seen = async () => (await circlesOf(meera.call))[0]
    expect(await seen()).toMatchObject({ lastArrivedAt: null, hasNew: false })
    await writes(arjun, `Words ${BAD}`, [circle])
    expect(await seen()).toMatchObject({ lastArrivedAt: null, hasNew: false })
    must(await arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
    const [newest] = must(await seeCircleTimeline(meera.call, circle)).items
    expect(await seen()).toMatchObject({ lastArrivedAt: newest?.arrivedAt, hasNew: true })
    await hearsThread(meera.call, asked.thread.id)
    expect(await seen()).toMatchObject({ lastArrivedAt: newest?.arrivedAt, hasNew: false })
  })

  it('11.16 One person can be in up to 30 circles, which is a setting. After that they can’t start or join another, and are told why. An invitation stays good until they have left one.', async () => {
    await open({ circlesPerPersonMax: 2 })
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    must(await startAlone(meera.call, 'Hers'))
    const cousins = must(await startAlone(arjun, 'Cousins'))
    must(await invite(arjun, cousins, 'Meera'))
    const token = await invitationFor(world, 'Meera')
    const refused = refusedAs('too_many_circles')
    expect([await startAlone(meera.call, 'Another'), await accepts(meera.call, token)]).toEqual([refused, refused])
    expect(await circlesOf(meera.call)).toHaveLength(2)
    must(await leaveCircle(meera.call, circle))
    must(await accepts(meera.call, token))
    expect((await circlesOf(meera.call)).map(({ name }) => name)).toEqual(['Hers', 'Cousins'])
  })
})
