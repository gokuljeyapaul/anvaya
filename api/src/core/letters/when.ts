import type { City, Input, PersonId } from '@anvaya/shared'
import { TimeZone } from '@anvaya/shared'
import { kmBetween, placeOf } from '../cities'
import type { Place } from '../cities'

/** By post, a letter takes a day, one more for each of these distances begun, and never longer than this. */
export interface LetterTimes {
  kmADay: number
  daysMax: number
}

export interface Correspondent {
  id: PersonId
  city: City | null
  timeZone: string | null
}

export interface Landing {
  personId: PersonId
  at: Date
  /** The day it is then where they live, such as 2027-01-13. */
  on: string
}

interface Sending {
  sender: Correspondent
  readers: Correspondent[]
  sentAt: Date
  times: LetterTimes
}

export type Landings = Landing[] | 'invalid_request' | { cityNeeded: PersonId[] }

const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * 60 * MINUTE_MS
const SOONEST_MS = MINUTE_MS
const LATEST_MS = 365 * DAY_MS
/** The post comes in the morning. */
const POST_HOUR = 9

/** When it reaches each of them. Worked out once, when it is sent, so moving house changes nothing. */
export function landingsOf(sendAs: Input<'sendLetter'>['sendAs'], sending: Sending): Landings {
  if (sendAs === 'post') return byPost(sending)
  const at = sendAs === 'now' ? sending.sentAt : new Date(sendAs.at)
  const wait = at.getTime() - sending.sentAt.getTime()
  if (sendAs !== 'now' && (wait < SOONEST_MS || wait > LATEST_MS)) return 'invalid_request'
  return sending.readers.map((reader) => ({
    personId: reader.id,
    at,
    on: dayIn(timeZoneOf(reader) ?? timeZoneOf(sending.sender) ?? 'UTC', at),
  }))
}

function byPost({ sender, readers, sentAt, times }: Sending): Landings {
  const from = placeIn(sender)
  const cityNeeded = [sender, ...readers].filter((person) => !placeIn(person)).map(({ id }) => id)
  if (!from || cityNeeded.length > 0) return { cityNeeded }
  return readers.flatMap((reader) => {
    const to = placeIn(reader)
    if (!to) return []
    const timeZone = timeZoneOf(reader) ?? 'UTC'
    // Counted from the day it is where the letter goes.
    const on = daysAfter(dayIn(timeZone, sentAt), daysBetween(from, to, times))
    return [{ personId: reader.id, at: momentIn(timeZone, on, POST_HOUR), on }]
  })
}

function daysBetween(from: Place, to: Place, { kmADay, daysMax }: LetterTimes): number {
  if (from.city === to.city) return 1
  return Math.min(1 + Math.ceil(kmBetween(from, to) / kmADay), daysMax)
}

const placeIn = ({ city }: Correspondent) => city && placeOf(city)

/** What they chose, or else what it is in their city. */
function timeZoneOf(person: Correspondent): string | null {
  const zones = [person.timeZone, placeIn(person)?.timeZone]
  return zones.find((zone) => TimeZone.safeParse(zone).success) ?? null
}

function dayIn(timeZone: string, moment: Date): string {
  return clockIn(timeZone, moment).toISOString().slice(0, 10)
}

const daysAfter = (day: string, count: number) => new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10)

/** The moment a clock there shows this hour on this day. Summer time may begin or end that very day. */
function momentIn(timeZone: string, day: string, hour: number): Date {
  const shown = Date.parse(day) + hour * 60 * MINUTE_MS
  const ahead = (moment: number) => clockIn(timeZone, new Date(moment)).getTime() - moment
  // The first guess is at most a day off, and so may be on the other side of a change. The second is not.
  const near = shown - ahead(shown)
  return new Date(shown - ahead(near))
}

/** What a clock there shows, written as if it were UTC. To the second, because a time zone is a whole number of them. */
function clockIn(timeZone: string, moment: Date): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(moment)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((one) => one.type === type)?.value)
  const seconds = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'))
  return new Date(seconds)
}
