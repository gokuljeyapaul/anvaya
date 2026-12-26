import type { Circle } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import { arjunStartsACircle, must } from './people'
import { newPerson, relativeIn, send, startAlone, updateProfile } from './circles'
import type { Someone } from './circles'
import type { Media } from './media'
import { seeCircleTimeline, seeTimeline } from './timelines'
import type { Entry, ForChild, Page, Paging } from './timelines'
import { createWorld } from './world'
import type { World, WorldOptions } from './world'
import type { List } from './home'

interface Who {
  personId: string
  name: string
}
/** All that somebody knows about a letter that hasn't reached them. */
export interface Envelope {
  id: string
  from: Who
  onItsWay: true
  /** A day, such as 2027-01-13. */
  landsOn: string
  forChild?: ForChild
}
export interface Delivery {
  person: Who
  /** `waits_for_you` until its sender says who its reader is. */
  status: 'on_its_way' | 'waits_for_you' | 'landed' | 'not_delivered'
  landsAt: string
  /** The day it is then where that person lives. */
  landsOn: string
}
/** An open letter. */
export interface Letter {
  id: string
  from: Who
  /** The person it is for, or null for everyone in the circle. */
  to: Who | null
  text: string | null
  media: Media[]
  sentAt: string
  /** Everyone it is for. Null for everyone but its sender. */
  deliveries: Delivery[] | null
  /** Where AI got the words, before their writer corrected them. Left out when somebody typed them. */
  textFrom?: 'speech' | 'pages'
  forChild?: ForChild
  /** For its sender only, while nobody else knows of it. */
  opensAt?: string
}
/** `letter` is null for any other kind. */
export type LetterEntry = Entry & { letter: Letter | null }
export type LetterPage = Omit<Page, 'items'> & { items: LetterEntry[] }

export type SendAs = 'now' | 'post' | { at: string }
export type Written = Partial<{ to: { personId: string } | 'everyone'; text: string | null; mediaIds: string[] }> & {
  sendAs?: unknown
  draftId?: string
  forChildId?: string
}
type Home = Pick<Circle, 'id'>
type Person = Pick<Someone, 'id'>

export const sendLetter = (call: Call, { id }: Home, letter: Written) =>
  send<Letter>(call, 'sendLetter', { circleId: id, text: null, mediaIds: [], sendAs: 'now', ...letter })
export const writeTo = (call: Call, circle: Home, { id }: Person, text: string, sendAs: SendAs = 'now') =>
  sendLetter(call, circle, { to: { personId: id }, text, sendAs })
export const writeToAll = (call: Call, circle: Home, text: string, sendAs: SendAs = 'now') =>
  sendLetter(call, circle, { to: 'everyone', text, sendAs })
export const seeLetter = (call: Call, letterId: string) => send<Letter>(call, 'seeLetter', { letterId })
export const seeLetters = (call: Call, paging: Paging = {}) => send<List<Letter>>(call, 'seeLetters', { ...paging })
/** What is still on its way to somebody. */
export const seeEnvelopes = (call: Call) => send<List<Envelope>>(call, 'seeEnvelopes', {})
export const takeBack = (call: Call, letterId: string) => send<object>(call, 'takeBackLetter', { letterId })
/** From their own side only. */
export const removeLetter = (call: Call, letterId: string) => send<object>(call, 'removeLetter', { letterId })

export const timelineOf = async (call: Call, paging: Paging = {}) =>
  must((await seeTimeline(call, paging)) as Result<LetterPage>)
export const circleTimelineOf = async (call: Call, circle: Home, paging: Paging = {}) =>
  must((await seeCircleTimeline(call, circle, paging)) as Result<LetterPage>)

/** What somebody has in hand, and how many are still on their way to them. */
export async function has(call: Call): Promise<{ letters: (string | null)[]; coming: number }> {
  const [letters, envelopes] = [must(await seeLetters(call)), must(await seeEnvelopes(call))]
  return { letters: letters.items.map(({ text }) => text), coming: envelopes.items.length }
}
/** How each delivery is going, by name, as only the sender can see. */
export async function goingTo(sender: Call, letterId: string): Promise<Record<string, string>> {
  const { deliveries } = must(await seeLetter(sender, letterId))
  return Object.fromEntries((deliveries ?? []).map(({ person, status }) => [person.name, status]))
}
export async function deliveryOf(letter: Result<Letter>): Promise<Delivery> {
  const [only, ...others] = must(await Promise.resolve(letter)).deliveries ?? []
  if (!only || others.length > 0) throw new Error('Expected one delivery')
  return only
}

const UNITS = { seconds: 1000, minutes: 60_000, hours: 3_600_000, days: 86_400_000 }

/** A clock that stands still until a test moves it. */
export function createClock(start: string | number = Date.now()) {
  let time = new Date(start).getTime()
  const later = (by: Partial<Record<keyof typeof UNITS, number>>) =>
    new Date(Object.entries(by).reduce((sum, [unit, count]) => sum + UNITS[unit as keyof typeof UNITS] * count, time))
  return {
    now: () => new Date(time),
    set: (to: string) => {
      time = new Date(to).getTime()
    },
    /** What it will say then, without moving it. */
    in: (by: Partial<Record<keyof typeof UNITS, number>>) => later(by).toISOString(),
    pass: (by: Partial<Record<keyof typeof UNITS, number>>) => {
      time = later(by).getTime()
    },
  }
}
export type Clock = ReturnType<typeof createClock>

export type LetterWorld = World & { clock: Clock }

/** `now` tells the backend the time. Everything about letters must ask it, and never the database. */
export async function letterWorld(start?: string | number, options: WorldOptions = {}): Promise<LetterWorld> {
  const clock = createClock(start)
  const world = await createWorld({ ...options, now: clock.now })
  return Object.assign(world, { clock })
}

export type Place = [name: string, country: string, timeZone: string | null]
export const CHENNAI: Place = ['Chennai', 'IN', 'Asia/Kolkata']
export const SINGAPORE: Place = ['Singapore', 'SG', 'Asia/Singapore']
export const BERLIN: Place = ['Berlin', 'DE', 'Europe/Berlin']

export async function livesIn(call: Call, name: string, [city, country, timeZone]: Place): Promise<void> {
  must(await updateProfile(call, { name, language: 'en-IN', city: { name: city, country }, timeZone }))
}

export interface Writers {
  arjun: Someone
  meera: Someone
  circle: Circle
}

/** Arjun in Chennai and Meera in Singapore, in a circle of two. */
export async function twoWriters(world: World, from: Place = CHENNAI, to: Place = SINGAPORE): Promise<Writers> {
  const arjun = await newPerson(world, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const meera = await relativeIn(world, circle, 'Meera')
  await livesIn(arjun.call, 'Arjun', from)
  await livesIn(meera.call, 'Meera', to)
  return { arjun, meera, circle }
}

/** Arjun, and Appa who has never signed in. */
export async function withAppa(world: World) {
  const { arjun, circle } = await arjunStartsACircle(world)
  const appa = circle.members.find(({ joined }) => !joined)
  if (!appa) throw new Error('Appa is not in this circle')
  return { arjun, circle, appa }
}
