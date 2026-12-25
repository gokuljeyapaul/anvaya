import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  askUndecided,
  coreOf,
  invitationFor,
  invite,
  leaveCircle,
  membersOf,
  newPerson,
  PASSWORD,
  relativeIn,
  removeMember,
  setRole,
  startAlone,
} from '../support/circles'
import type { Someone } from '../support/circles'
import { appaIn, APPA_LOGIN, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'
import type { World, WorldOptions } from '../support/world'
import { accepts, joins } from '../support/invitations'
import { atHome } from '../support/home'

const refusedAs = (error: string) => ({ ok: false, error })
const HIDDEN = refusedAs('not_found')
const FULL = refusedAs('circle_full')
const LAST = refusedAs('last_core_member')

describe('circles', () => {
  let world: World
  let house: Awaited<ReturnType<typeof arjunStartsACircle>>
  const open = async (options?: WorldOptions) => {
    world = await createWorld(options)
    house = await arjunStartsACircle(world)
  }

  beforeEach(() => open())
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  let homes = 0
  /** Each lives somewhere else, because one home can't open so many accounts in a day. */
  const relative = (name: string) => {
    homes += 1
    const browser = () => world.browser(undefined, `198.51.100.${String(homes)}`)
    return relativeIn({ ...world, browser }, house.circle, name)
  }
  const join = async (name: string, password = PASSWORD) =>
    joins(world.browser(), await invitationFor(world, name), { password })
  const namesNow = async () => (await membersOf(house.arjun, house.circle)).map(({ name }) => name).toSorted()
  /**
   * What people doing something at the same moment were told. The test database runs one transaction at a
   * time, so this catches a check made outside the transaction, but not a missing lock.
   */
  const together = async (...both: Promise<{ ok: boolean; error?: string }>[]) =>
    (await Promise.all(both)).map((result) => (result.ok ? 'ok' : result.error)).toSorted()

  it('hold 15 people and 5 core members unless told otherwise', async () => {
    const { arjun, circle } = house
    const four: Someone[] = []
    for (const name of ['Meera', 'Kavya', 'Latha', 'Mohan']) four.push(await relative(name))
    for (const { id } of four) must(await setRole(arjun, circle, id, 'core'))
    const sixth = await relative('Suresh')
    expect(await setRole(arjun, circle, sixth.id, 'core')).toEqual(refusedAs('core_full'))

    for (let i = 7; i < 14; i += 1) await relative(`Cousin${String(i)}`)
    must(await invite(arjun, circle, 'Kamala'))
    must(await join('Kamala'))
    expect(await namesNow()).toHaveLength(15)
    expect(await invite(arjun, circle, 'Diya')).toEqual(FULL)
  })

  describe('with room for three', () => {
    beforeEach(() => open({ circlePeopleMax: 3, circleCoreMax: 2 }))

    it('let more be invited than fit, and the last to join waits without losing the invitation', async () => {
      const { arjun, circle } = house
      must(await invite(arjun, circle, 'Kamala'))
      must(await invite(arjun, circle, 'Diya'))
      const kamala = must(await join('Kamala'))

      expect(await join('Diya', 'a-password-she-forgets')).toEqual(FULL)
      expect(
        await world.browser()('signIn', { email: 'diya@example.com', password: 'a-password-she-forgets' }),
      ).toEqual(refusedAs('wrong_credentials'))
      expect((await world.db.query(`select 1 from person where name = 'Diya'`)).rows).toEqual([])

      must(await removeMember(arjun, circle, kamala.id))
      // A different password works only if no half-made account is in the way.
      must(await join('Diya'))
      expect(await namesNow()).toEqual(['Arjun', 'Diya', 'Raman'])
    })

    it('make someone with an account wait too', async () => {
      const { arjun, circle } = house
      const diya = await newPerson(world, 'Diya')
      must(await invite(arjun, circle, 'Diya'))
      const meera = await relative('Meera')
      const token = await invitationFor(world, 'Diya')

      expect(await accepts(diya.call, token)).toEqual(FULL)
      must(await leaveCircle(meera.call, circle))
      must(await accepts(diya.call, token))
      expect(await namesNow()).toEqual(['Arjun', 'Diya', 'Raman'])
    })

    it('always let Appa join, because he already has his place', async () => {
      const { arjun, circle } = house
      await relative('Meera')
      const who = { kind: 'already_here', personId: appaIn(circle) } as const
      must(await arjun('invite', { circleId: circle.id, email: APPA_LOGIN.email, who }))
      await world.settle()
      const token = /\/join#([\w-]+)/.exec(world.email.sent.at(-1)?.text ?? '')?.[1] ?? ''
      must(await joins(world.browser(), token, { password: APPA_LOGIN.password }))
      expect(await namesNow()).toEqual(['Arjun', 'Meera', 'Raman'])
    })

    it('never overfill when two people join at the same moment', async () => {
      const { arjun, circle } = house
      const kavya = await newPerson(world, 'Kavya')
      for (const name of ['Kamala', 'Diya', 'Kavya']) must(await invite(arjun, circle, name))
      const token = await invitationFor(world, 'Kavya')

      const told = await together(join('Kamala'), join('Diya'), accepts(kavya.call, token))
      expect(told).toEqual(['circle_full', 'circle_full', 'ok'])
      expect(await namesNow()).toHaveLength(3)
      const { rows } = await world.db.query(`select 1 from person where login_id is not null and name <> 'Kavya'`)
      const joined = (await namesNow()).filter((name) => ['Kamala', 'Diya'].includes(name))
      expect(rows).toHaveLength(1 + joined.length)
    })

    it('never make one core member too many, even at the same moment', async () => {
      await open({ circlePeopleMax: 5, circleCoreMax: 2 })
      const { arjun, circle } = house
      const [meera, kavya] = [await relative('Meera'), await relative('Kavya')]
      const told = await together(setRole(arjun, circle, meera.id, 'core'), setRole(arjun, circle, kavya.id, 'core'))
      expect(told).toEqual(['core_full', 'ok'])
      expect(await coreOf(arjun, circle)).toHaveLength(2)
    })
  })

  describe('core members', () => {
    it('are chosen only by core members, from people who have joined', async () => {
      const { arjun, circle } = house
      const [meera, kavya] = [await relative('Meera'), await relative('Kavya')]
      const stranger = await newPerson(world, 'Suresh')

      expect(await setRole(meera.call, circle, meera.id, 'core')).toEqual(HIDDEN)
      expect(await setRole(arjun, circle, appaIn(circle), 'core')).toEqual(refusedAs('must_join_first'))
      expect(await setRole(arjun, circle, stranger.id, 'core')).toEqual(HIDDEN)

      const changed = must(await setRole(arjun, circle, meera.id, 'core'))
      expect(changed).toMatchObject({ id: meera.id, name: 'Meera', role: 'core' })
      // Asking twice changes nothing.
      must(await setRole(arjun, circle, meera.id, 'core'))
      must(await setRole(meera.call, circle, kavya.id, 'core'))
      must(await setRole(kavya.call, circle, meera.id, 'member'))
      expect(await invite(meera.call, circle, 'Diya')).toEqual(HIDDEN)
    })

    it('can remove one another, and that ends everything at once', async () => {
      const { arjun, circle } = house
      const meera = await relative('Meera')
      must(await setRole(arjun, circle, meera.id, 'core'))
      const me = must(await atHome(arjun)).me.id

      must(await removeMember(meera.call, circle, me))
      expect(await arjun('seeCircle', { circleId: circle.id })).toEqual(HIDDEN)
      expect(await invite(arjun, circle, 'Diya')).toEqual(HIDDEN)
      expect(await removeMember(meera.call, circle, meera.id)).toEqual(LAST)
    })

    it('have no power in a circle where they are only a member', async () => {
      const { circle } = house
      const meera = await relative('Meera')
      const kavya = await relative('Kavya')
      const hers = must(await startAlone(meera.call, "Meera's side"))
      await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
        hers.id,
        kavya.id,
      ])
      must(await setRole(meera.call, hers, kavya.id, 'core'))

      for (const refusal of [
        await setRole(meera.call, circle, kavya.id, 'core'),
        await removeMember(meera.call, circle, kavya.id),
        await invite(meera.call, circle, 'Diya'),
      ]) {
        expect(refusal).toEqual(HIDDEN)
      }
      expect(await coreOf(kavya.call, circle)).toEqual(['Arjun'])
    })

    it.each([
      ['leave', leaveCircle],
      ['step down', (call: Someone['call'], circle: Circle, me: string) => setRole(call, circle, me, 'member')],
    ] as const)('cannot both %s at the same moment', async (_what, goes) => {
      const { arjun, circle } = house
      const meera = await relative('Meera')
      must(await setRole(arjun, circle, meera.id, 'core'))
      const me = must(await atHome(arjun)).me.id

      expect(await together(goes(arjun, circle, me), goes(meera.call, circle, meera.id))).toEqual([
        'last_core_member',
        'ok',
      ])
      const { rows } = await world.db.query(
        `select 1 from circle_member where circle_id = $1 and role = 'core' and removed_at is null`,
        [circle.id],
      )
      expect(rows).toHaveLength(1)
    })

    it('cannot both put the other out at the same moment', async () => {
      const { arjun, circle } = house
      const meera = await relative('Meera')
      const me = must(await atHome(arjun)).me.id
      for (const act of [
        (call: Someone['call'], id: typeof me) => setRole(call, circle, id, 'member'),
        (call: Someone['call'], id: typeof me) => removeMember(call, circle, id),
      ]) {
        must(await setRole(arjun, circle, meera.id, 'core'))
        const told = await together(act(arjun, meera.id), act(meera.call, me))
        expect(told.filter((one) => one === 'ok')).toHaveLength(1)
        const { rows } = await world.db.query(
          `select 1 from circle_member where circle_id = $1 and role = 'core' and removed_at is null`,
          [circle.id],
        )
        expect(rows).toHaveLength(1)
        await world.db.query(
          `update circle_member set role = 'core', removed_at = null where circle_id = $1 and person_id = $2`,
          [circle.id, me],
        )
      }
    })
  })

  describe('leaving', () => {
    it('ends access at once, and frees a place', async () => {
      const { arjun, circle } = house
      const meera = await relative('Meera')
      must(await leaveCircle(meera.call, circle))

      expect(must(await atHome(meera.call)).circles).toEqual([])
      expect(await meera.call('seeCircle', { circleId: circle.id })).toEqual(HIDDEN)
      expect(await leaveCircle(meera.call, circle)).toEqual(HIDDEN)
      expect(await namesNow()).toEqual(['Arjun', 'Raman'])
      expect(await setRole(arjun, circle, meera.id, 'core')).toEqual(HIDDEN)
    })

    it.each(['leaves', 'is removed'])('a core member who %s can come back, as an ordinary member', async (how) => {
      const { arjun, circle } = house
      const meera = await relative('Meera')
      must(await setRole(arjun, circle, meera.id, 'core'))
      must(how === 'leaves' ? await leaveCircle(meera.call, circle) : await removeMember(arjun, circle, meera.id))

      must(await invite(arjun, circle, 'Meera'))
      must(await accepts(meera.call, await invitationFor(world, 'Meera')))
      expect(await namesNow()).toEqual(['Arjun', 'Meera', 'Raman'])
      expect(await coreOf(arjun, circle)).toEqual(['Arjun'])
    })
  })

  describe('asking without joining', () => {
    const question = () => ({ circleId: house.circle.id, tellerId: appaIn(house.circle), question: QUESTION })

    it('is for core members to choose, and refusing leaves nothing behind', async () => {
      const meera = await relative('Meera')
      expect(await ask(meera.call, { ...question(), withoutJoining: true })).toEqual(HIDDEN)
      const { rows } = await world.db.query(
        'select 1 from thread union all select 1 from turn union all select 1 from link',
      )
      expect(rows).toEqual([])

      must(await ask(meera.call, { ...question(), withoutJoining: false }))
      must(await setRole(house.arjun, house.circle, meera.id, 'core'))
      expect(must(await ask(meera.call, { ...question(), withoutJoining: true })).linkUrl).toContain('/answer#')
    })

    it('must be chosen one way or the other', async () => {
      expect(await askUndecided(house.arjun, question())).toEqual(refusedAs('invalid_request'))
    })

    it('never gives a private link to someone who has joined', async () => {
      const meera = await relative('Meera')
      const asked = must(await ask(house.arjun, { ...question(), tellerId: meera.id, withoutJoining: true }))
      expect(asked).toMatchObject({ expiresAt: null })
      expect(asked.linkUrl).toContain('/threads/')
      expect((await world.db.query('select 1 from link')).rows).toEqual([])
    })
  })
})
