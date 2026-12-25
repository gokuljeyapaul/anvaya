import type { CircleId, PersonId } from '@anvaya/shared'
import { saidNotThem } from '../../access/knowing'
import type { DatabasePort } from '../../integrations/ports'
import { plain } from './plain'

/** Somebody, in one of the circles they share. */
export interface Place {
  personId: PersonId
  name: string
  /** What the one who is talking calls them there. */
  callName: string | null
  circleId: CircleId
  circleName: string
}

/** Everybody they could mean, once for each circle, starting with the first circle the two shared. */
export function peopleOf(db: DatabasePort, personId: PersonId): Promise<Place[]> {
  return db.query<Place>(
    `select person.id as "personId", person.name, called.name as "callName",
            circle.id as "circleId", circle.name as "circleName"
       from circle_member mine
       join circle_member theirs on theirs.circle_id = mine.circle_id
        and theirs.person_id <> mine.person_id and theirs.removed_at is null
       join person on person.id = theirs.person_id and person.name is not null
       join circle on circle.id = mine.circle_id
       left join call_name called
         on called.circle_id = circle.id and called.caller_id = $1 and called.person_id = person.id
      where mine.person_id = $1 and mine.removed_at is null
      order by greatest(mine.added_at, theirs.added_at), circle.id, person.id`,
    [personId],
  )
}

export const calledAs = ({ callName, name }: Place) => callName ?? name

/** What everybody is called, by their own name and by the one they are called. */
export const namesOf = (people: Place[]) => [
  ...new Set(people.flatMap(({ name, callName }) => (callName === null ? [name] : [name, callName]))),
]

/** The one of these names that is all they said. Null when they said anything else as well. */
export function nameAlone(said: string, names: string[]): string | null {
  const words = plain(said)
  return words === '' ? null : (names.find((name) => plain(name) === words) ?? null)
}

/** Everybody with this name, wherever else they are too. */
export function placesOf(people: Place[], name: string): Place[] {
  const isCalled = (one: Place) => [one.name, one.callName].some((theirs) => theirs !== null && isSame(theirs, name))
  const meant = people.filter(isCalled).map(({ personId }) => personId)
  return people.filter(({ personId }) => meant.includes(personId))
}

const isSame = (one: string, other: string) => one === other || plain(one) === plain(other)

/** Each of them once, where they may be written to. Leaves out whoever the writer has said "Not them" about. */
export async function mayWriteTo(db: DatabasePort, writer: PersonId, places: Place[]): Promise<Place[]> {
  const open = new Map<PersonId, Place>()
  for (const place of places) {
    if (open.has(place.personId)) continue
    const isNotThem = await saidNotThem(db, { circleId: place.circleId, writer, reader: place.personId })
    if (!isNotThem) open.set(place.personId, place)
  }
  return [...open.values()]
}
