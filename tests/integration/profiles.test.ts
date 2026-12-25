import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { membersOf, newPerson, relativeIn, seeProfile, updateProfile } from '../support/circles'
import { appaJoins, appaTellsAStory, must, arjunIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

const GOOD = {
  name: 'Arjun',
  language: 'en-IN',
  city: { name: 'Berlin', country: 'DE' },
  timeZone: 'Europe/Berlin',
}

describe('a profile', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it.each([
    ['a blank name', { name: ' ' }],
    ['a language we do not know', { language: 'xx-IN' }],
    ['a city with no name', { city: { name: ' ', country: 'DE' } }],
    ['a city with no country', { city: { name: 'Berlin' } }],
    ['a country written out', { city: { name: 'Chennai', country: 'India' } }],
    ['a country that is not letters', { city: { name: 'Chennai', country: '91' } }],
    ['a city as long as a letter', { city: { name: 'x'.repeat(5000), country: 'DE' } }],
    ['a time zone nobody lives in', { timeZone: 'Mars/Olympus' }],
    // It would be an hour wrong for half the year.
    ['a number instead of a time zone', { timeZone: '+01:00' }],
  ])('refuses %s, and keeps what was there', async (_what, wrong) => {
    must(await updateProfile(asked.arjun, GOOD))
    expect(await updateProfile(asked.arjun, { ...GOOD, name: 'Changed', ...wrong })).toEqual({
      ok: false,
      error: 'invalid_request',
    })
    expect(must(await seeProfile(asked.arjun))).toMatchObject(GOOD)
  })

  it('can forget the city and the time zone again', async () => {
    must(await updateProfile(asked.arjun, GOOD))
    must(await updateProfile(asked.arjun, { ...GOOD, city: null, timeZone: null }))
    expect(must(await seeProfile(asked.arjun))).toMatchObject({ name: 'Arjun', city: null, timeZone: null })
    expect((await membersOf(asked.arjun, asked.circle)).map(({ city }) => city)).toEqual([null, null])
  })

  it('belongs to whoever is signed in, whatever else is sent', async () => {
    const meera = await newPerson(world, 'Meera')
    must(await updateProfile(meera.call, { ...GOOD, name: 'Meera K', id: arjunIn(asked.circle), joined: false }))
    expect(must(await seeProfile(meera.call))).toMatchObject({ id: meera.id, name: 'Meera K', joined: true })
    expect(must(await seeProfile(asked.arjun)).name).toBe('Arjun')
    expect(await seeProfile(world.browser())).toEqual({ ok: false, error: 'sign_in_required' })
  })

  it('never tells the family an email address or a time zone', async () => {
    const appa = await appaJoins(world, asked)
    must(await updateProfile(asked.arjun, GOOD))
    const meera = await relativeIn(world, asked.circle, 'Meera')
    const circleId = asked.circle.id
    const threadId = asked.thread.id

    const seen = JSON.stringify([
      await atHome(meera.call),
      await meera.call('seeCircle', { circleId }),
      await atHome(appa),
      await appa('seeThread', { threadId }),
    ])
    expect(seen).toContain('"country":"DE"')
    expect(seen).not.toMatch(/@example\.com|Europe|timeZone/)
  })
})
