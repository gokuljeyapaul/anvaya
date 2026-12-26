import type { Circle, CircleId, Member, PersonId } from '@anvaya/shared'

export interface Askable {
  circleId: CircleId
  circleName: string
  personId: PersonId
  /** What the person asking calls them, such as "Appa". */
  name: string
  joined: boolean
  /** They can answer from a private link, without an account. Not after their first story. */
  byLink: boolean
}

export interface Place {
  circleId: CircleId
  circleName: string
}

const runs = ({ members }: Circle, me: PersonId) => members.some(({ id, role }) => id === me && role === 'core')

export function askableIn(circle: Circle, me: PersonId): Askable[] {
  const isCore = runs(circle, me)
  const place = { circleId: circle.id, circleName: circle.name }
  return circle.members.filter(({ id }) => id !== me).map((member) => askable(place, member, isCore))
}

export const askable = (place: Place, { id: personId, name, callName, joined }: Member, isCore: boolean): Askable => ({
  ...place,
  ...{ personId, name: callName ?? name, joined, byLink: isCore && !joined },
})

/** Where they may add somebody. */
export const placesToAdd = (circles: Circle[], me: PersonId): Place[] =>
  circles.filter((circle) => runs(circle, me)).map(({ id: circleId, name: circleName }) => ({ circleId, circleName }))

/** Whoever the page was opened for. With only one person to ask, it is them. */
export function firstOf(
  people: Askable[],
  { personId, circleId }: { personId?: string | undefined; circleId?: string | undefined },
): Askable | null {
  const inCircle = people.filter((one) => circleId === undefined || one.circleId === circleId)
  const wanted = inCircle.find((one) => one.personId === personId)
  return wanted ?? (people.length === 1 ? (people[0] ?? null) : null)
}
