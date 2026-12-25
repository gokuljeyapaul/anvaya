import { contract } from '@anvaya/shared'
import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { membersOf, newPerson, relativeIn, seeProfile, send, setMemberCity, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { BERLIN, deliveryOf, letterWorld, livesIn, withAppa, writeTo } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must, PAATI_LOGIN } from '../support/people'
import { atHome } from '../support/home'
import { accepts, joins } from '../support/invitations'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const MADURAI = { city: { name: 'Madurai', country: 'IN' }, timeZone: 'Asia/Kolkata' }

it('is offered as PATCH, for core members', () => {
  expect(new Map<string, unknown>(Object.entries(contract)).get('changeMember')).toMatchObject({
    method: 'PATCH',
    path: '/circles/:circleId/members/:personId',
    access: { who: 'member', thing: 'circle' },
  })
})

describe("the city of someone who hasn't joined", () => {
  let world: LetterWorld
  let arjun: Call
  let circle: Circle
  let appa: Pick<Someone, 'id'>

  beforeEach(async () => {
    world = await letterWorld('2027-01-10T06:30:00.000Z')
    ;({ arjun, circle, appa } = await withAppa(world))
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const cityOf = async (id: string) => (await membersOf(arjun, circle)).find((one) => one.id === id)?.city

  it('is set by a core member, and nobody is told the time zone', async () => {
    const seen = must(await setMemberCity(arjun, circle, appa.id, MADURAI))
    expect(seen).toMatchObject({ id: appa.id, city: MADURAI.city })
    const home = await atHome(arjun)
    expect(JSON.stringify([seen, home])).not.toMatch(/Asia|timeZone/u)
    must(await setMemberCity(arjun, circle, appa.id, { city: null }))
    expect(await cityOf(appa.id)).toBeNull()
  })

  it('lets a letter go to them by post', async () => {
    await livesIn(arjun, 'Arjun', ['Madurai', 'IN', 'Asia/Kolkata'])
    expect(await writeTo(arjun, circle, appa, 'By post', 'post')).toMatchObject({ error: 'city_needed' })
    must(await setMemberCity(arjun, circle, appa.id, MADURAI))
    const { landsAt } = await deliveryOf(await writeTo(arjun, circle, appa, 'By post', 'post'))
    expect(landsAt).toBe('2027-01-11T03:30:00.000Z')
  })

  it('is refused to anyone else, and for anyone who can say it themselves', async () => {
    const meera = await relativeIn(world, circle, 'Meera')
    const suresh = await newPerson(world, 'Suresh')
    const others = must(await startAlone(suresh.call, 'Others'))
    for (const { call } of [meera, suresh]) {
      expect(await setMemberCity(call, circle, appa.id, MADURAI)).toEqual(HIDDEN)
    }
    const me = must(await seeProfile(arjun)).id
    for (const id of [meera.id, me]) expect(await setMemberCity(arjun, circle, id, MADURAI)).toEqual(INVALID)
    // One is somewhere else, and one is nobody.
    for (const id of [suresh.id, crypto.randomUUID()]) {
      expect(await setMemberCity(arjun, circle, id, MADURAI)).toEqual(HIDDEN)
    }
    expect(await setMemberCity(suresh.call, others, appa.id, MADURAI)).toEqual(HIDDEN)
    expect((await setMemberCity(world.browser(), circle, appa.id, MADURAI)).ok).toBe(false)
    expect(await cityOf(appa.id)).toBeNull()
  })

  it.each([
    ['a country written out', { city: { name: 'Madurai', country: 'India' } }],
    ['no name', { city: { name: ' ', country: 'IN' } }],
    ['a made-up time zone', { ...MADURAI, timeZone: 'Mars/Olympus' }],
    ['nothing said about a city', {}],
  ])('refuses %s', async (_what, where) => {
    must(await setMemberCity(arjun, circle, appa.id, MADURAI))
    expect(await setMemberCity(arjun, circle, appa.id, where)).toEqual(INVALID)
    expect(await cityOf(appa.id)).toEqual(MADURAI.city)
  })

  async function invited(): Promise<string> {
    const who = { kind: 'already_here', personId: appa.id } as const
    must(await arjun('invite', { circleId: circle.id, email: PAATI_LOGIN.email, who }))
    await world.settle()
    return /\/join#([\w-]+)/.exec(world.email.sent.at(-1)?.text ?? '')?.[1] ?? ''
  }

  it('becomes theirs when they join, and then only they can change it', async () => {
    must(await setMemberCity(arjun, circle, appa.id, MADURAI))
    const call = world.browser()
    const { id } = must(await joins(call, await invited(), { password: PAATI_LOGIN.password }))
    expect(must(await seeProfile(call))).toMatchObject(MADURAI)
    expect(await setMemberCity(arjun, circle, id, { city: null })).toEqual(INVALID)
    await livesIn(call, 'Raman', BERLIN)
    expect(await cityOf(id)).toEqual({ name: 'Berlin', country: 'DE' })
  })

  it('never keeps the time zone of the city before', async () => {
    must(await setMemberCity(arjun, circle, appa.id, MADURAI))
    // Said without a time zone, not even an empty one.
    must(
      await send(arjun, 'changeMember', {
        circleId: circle.id,
        personId: appa.id,
        city: { name: 'Berlin', country: 'DE' },
      }),
    )
    const call = world.browser()
    must(await joins(call, await invited(), { password: PAATI_LOGIN.password }))
    expect(must(await seeProfile(call))).toMatchObject({ city: { name: 'Berlin', country: 'DE' }, timeZone: null })
  })

  it.each([
    ['their own', true],
    ['the one set for them, when they had said nothing', false],
  ])('for someone who had an account already is %s', async (_whose, said) => {
    must(await setMemberCity(arjun, circle, appa.id, MADURAI))
    const call = world.browser()
    must(await call('signUp', { ...PAATI_LOGIN, name: 'Raman', language: 'ta-IN' }))
    if (said) await livesIn(call, 'Raman', BERLIN)
    must(await accepts(call, await invited()))
    const berlin = { city: { name: 'Berlin', country: 'DE' }, timeZone: 'Europe/Berlin' }
    expect(must(await seeProfile(call))).toMatchObject(said ? berlin : MADURAI)
  })
})
