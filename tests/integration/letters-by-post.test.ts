import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { relativeIn, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import {
  BERLIN,
  CHENNAI,
  deliveryOf,
  has,
  letterWorld,
  livesIn,
  seeEnvelopes,
  SINGAPORE,
  twoWriters,
  withAppa,
  writeTo,
  writeToAll,
} from '../support/letters'
import type { LetterWorld, Place } from '../support/letters'
import { must } from '../support/people'

const NOON = '2027-01-10T06:30:00.000Z'
const KOLKATA = 'Asia/Kolkata'
let world: LetterWorld

beforeEach(async () => {
  world = await letterWorld(NOON)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

/** Sent between these two places, when does it land? */
async function posted(from: Place, to: Place, sentAt = NOON): Promise<[day: string, moment: string]> {
  world.clock.set(sentAt)
  const { arjun, meera, circle } = await twoWriters(world, from, to)
  const { landsOn, landsAt } = await deliveryOf(await writeTo(arjun.call, circle, meera, 'By post', 'post'))
  return [landsOn, landsAt]
}

/** One day in the same city. Otherwise one more for each 1,500 km begun, in a straight line, and ten at most. */
it.each<[string, Place, Place, day: string]>([
  ['the same city', CHENNAI, CHENNAI, '2027-01-11'],
  ['the same city, typed otherwise', CHENNAI, ['  chennai ', 'IN', KOLKATA], '2027-01-11'],
  [
    'the same city, without its accent',
    ['Zürich', 'CH', 'Europe/Zurich'],
    ['Zurich', 'CH', 'Europe/Zurich'],
    '2027-01-11',
  ],
  ['Chennai to Bengaluru, 290 km', CHENNAI, ['Bengaluru', 'IN', KOLKATA], '2027-01-12'],
  ['the same, by its older name', CHENNAI, ['Bangalore', 'IN', KOLKATA], '2027-01-12'],
  ['1,033 km', CHENNAI, ['Mumbai', 'IN', KOLKATA], '2027-01-12'],
  ['1,755 km', CHENNAI, ['Delhi', 'IN', KOLKATA], '2027-01-13'],
  ['Chennai to Singapore, 2,902 km', CHENNAI, SINGAPORE, '2027-01-13'],
  ['Berlin to Chennai, 7,299 km', BERLIN, CHENNAI, '2027-01-16'],
  ['Berlin to Singapore, 9,917 km', BERLIN, SINGAPORE, '2027-01-18'],
  [
    'London to Auckland, 18,337 km',
    ['London', 'GB', 'Europe/London'],
    ['Auckland', 'NZ', 'Pacific/Auckland'],
    '2027-01-20',
  ],
  ['two cities with one name', ['Hyderabad', 'IN', KOLKATA], ['Hyderabad', 'PK', 'Asia/Karachi'], '2027-01-12'],
  ['a village nobody has heard of, from the middle of India', ['Nowhereville', 'IN', KOLKATA], SINGAPORE, '2027-01-14'],
])('%s', async (_what, from, to, day) => {
  expect((await posted(from, to))[0]).toBe(day)
})

/** Counted from the day it is where the letter goes, so a letter over the date line takes neither hours nor extra days. */
it.each<[string, Place, Place, sent: string, landsOn: string, landsAt: string]>([
  ['9 in the morning there', CHENNAI, SINGAPORE, NOON, '2027-01-13', '2027-01-13T01:00:00.000Z'],
  [
    'just before midnight there',
    CHENNAI,
    SINGAPORE,
    '2027-01-10T15:59:59.999Z',
    '2027-01-13',
    '2027-01-13T01:00:00.000Z',
  ],
  [
    'just after midnight there',
    CHENNAI,
    SINGAPORE,
    '2027-01-10T16:00:00.000Z',
    '2027-01-14',
    '2027-01-14T01:00:00.000Z',
  ],
  [
    'after midnight here only',
    SINGAPORE,
    CHENNAI,
    '2027-01-10T16:00:00.000Z',
    '2027-01-13',
    '2027-01-13T03:30:00.000Z',
  ],
  [
    'eastward over the date line',
    ['Apia', 'WS', 'Pacific/Apia'],
    ['Pago Pago', 'AS', 'Pacific/Pago_Pago'],
    '2027-01-10T12:00:00.000Z',
    '2027-01-12',
    '2027-01-12T20:00:00.000Z',
  ],
  [
    'westward over the date line',
    ['Pago Pago', 'AS', 'Pacific/Pago_Pago'],
    ['Apia', 'WS', 'Pacific/Apia'],
    '2027-01-11T10:00:00.000Z',
    '2027-01-13',
    '2027-01-12T20:00:00.000Z',
  ],
  ['the day summer time begins', BERLIN, BERLIN, '2027-03-27T12:00:00.000Z', '2027-03-28', '2027-03-28T07:00:00.000Z'],
  ['the day before that', BERLIN, BERLIN, '2027-03-26T12:00:00.000Z', '2027-03-27', '2027-03-27T08:00:00.000Z'],
  ['the day summer time ends', BERLIN, BERLIN, '2027-10-30T12:00:00.000Z', '2027-10-31', '2027-10-31T08:00:00.000Z'],
  ['a leap day', BERLIN, BERLIN, '2028-02-28T12:00:00.000Z', '2028-02-29', '2028-02-29T08:00:00.000Z'],
  ['a new year', CHENNAI, SINGAPORE, '2027-12-30T06:00:00.000Z', '2028-01-02', '2028-01-02T01:00:00.000Z'],
])('lands at the right moment: %s', async (_what, from, to, sent, landsOn, landsAt) => {
  expect(await posted(from, to, sent)).toEqual([landsOn, landsAt])
})

it.each<[string, Place, landsAt: string]>([
  ['their city, when they gave no time zone', ['Singapore', 'SG', null], '2027-01-13T01:00:00.000Z'],
  ['their country, when nobody knows the city', ['Kampong Nowhere', 'SG', null], '2027-01-13T01:00:00.000Z'],
  ['their own time zone before their city', ['Singapore', 'SG', 'Europe/Berlin'], '2027-01-13T08:00:00.000Z'],
])('takes the time from %s', async (_what, to, landsAt) => {
  expect((await posted(CHENNAI, to))[1]).toBe(landsAt)
})

it('asks no outside service where a city is', async () => {
  const outside = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('The network was asked'))
  try {
    expect((await posted(CHENNAI, SINGAPORE))[0]).toBe('2027-01-13')
    expect(outside).not.toHaveBeenCalled()
  } finally {
    outside.mockRestore()
  }
})

it('stays the same when they move, or change their time zone', async () => {
  const { arjun, meera, circle } = await twoWriters(world)
  const { id } = must(await writeTo(arjun.call, circle, meera, 'By post', 'post'))
  await livesIn(meera.call, 'Meera', BERLIN)
  await livesIn(arjun.call, 'Arjun', ['Mumbai', 'IN', KOLKATA])
  expect(must(await seeEnvelopes(meera.call)).items).toMatchObject([{ id, landsOn: '2027-01-13' }])
  world.clock.set('2027-01-13T00:59:59.999Z')
  expect(await has(meera.call)).toEqual({ letters: [], coming: 1 })
  world.clock.set('2027-01-13T01:00:00.000Z')
  expect(await has(meera.call)).toEqual({ letters: ['By post'], coming: 0 })
})

it('to a circle reaches everyone at their own time', async () => {
  const { arjun, meera, circle } = await twoWriters(world)
  const kavya = await relativeIn(world, circle, 'Kavya')
  await livesIn(kavya.call, 'Kavya', BERLIN)
  const { deliveries } = must(await writeToAll(arjun.call, circle, 'For all of you', 'post'))
  const when = (deliveries ?? []).map(({ person, landsOn, landsAt }) => [person.name, landsOn, landsAt])
  expect(when.toSorted()).toEqual([
    ['Kavya', '2027-01-16', '2027-01-16T08:00:00.000Z'],
    ['Meera', '2027-01-13', '2027-01-13T01:00:00.000Z'],
  ])
  world.clock.set('2027-01-14T00:00:00.000Z')
  expect(await has(meera.call)).toEqual({ letters: ['For all of you'], coming: 0 })
  expect(await has(kavya.call)).toEqual({ letters: [], coming: 1 })
})

describe('without a city', () => {
  const nowhere = (call: Someone['call'], name: string) =>
    updateProfile(call, { name, language: 'en-IN', city: null, timeZone: 'Asia/Singapore' })

  it('says whose is needed, and nothing about where anyone else lives', async () => {
    const { arjun, meera, circle } = await twoWriters(world)
    const kavya = await relativeIn(world, circle, 'Kavya')
    const needs = (...people: string[]) => ({ ok: false, error: 'city_needed', people: people.toSorted() })
    const sorted = async (sending: ReturnType<typeof writeTo>) => {
      const answer = (await sending) as { people?: string[] }
      return { ...answer, people: answer.people?.toSorted() }
    }
    expect(await sorted(writeTo(arjun.call, circle, kavya, 'By post', 'post'))).toEqual(needs(kavya.id))
    expect(await sorted(writeToAll(arjun.call, circle, 'By post', 'post'))).toEqual(needs(kavya.id))
    await nowhere(arjun.call, 'Arjun')
    expect(await sorted(writeTo(arjun.call, circle, meera, 'By post', 'post'))).toEqual(needs(arjun.id))
    expect(await sorted(writeToAll(arjun.call, circle, 'By post', 'post'))).toEqual(needs(arjun.id, kavya.id))
    expect(await has(meera.call)).toEqual({ letters: [], coming: 0 })
  })

  it('counts a country that does not exist as none', async () => {
    const { arjun, meera, circle } = await twoWriters(world, CHENNAI, ['Atlantis', 'QQ', null])
    expect(await writeTo(arjun.call, circle, meera, 'By post', 'post')).toMatchObject({ error: 'city_needed' })
  })

  it('still sends at once, or at a chosen time', async () => {
    const { arjun, circle, appa } = await withAppa(world)
    must(await writeTo(arjun, circle, appa, 'Now'))
    must(await writeTo(arjun, circle, appa, 'Tomorrow', { at: world.clock.in({ days: 1 }) }))
    expect(await writeTo(arjun, circle, appa, 'By post', 'post')).toMatchObject({ error: 'city_needed' })
  })
})
