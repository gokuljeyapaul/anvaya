import type { Circle, CircleId, Input, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { createMembers } from './members'
import { addMember, saveCallName } from './places'
import type { CircleLimits } from './places'
import { seeCircle } from './see-circle'

/**
 * People, circles, relationships and invitations.
 * Owns: person, circle, circle_member, relationship, call_name, invitation.
 */
export function createCircles(db: DatabasePort, limits: CircleLimits) {
  return {
    /** Whoever starts it runs it. A first teller needs no login, and can also be added later. */
    start(starter: PersonId, { name, teller }: Input<'startCircle'>): Promise<Circle> {
      return db.transaction(async (tx) => {
        const circleId = await insertedId<CircleId>(tx, 'insert into circle (name) values ($1) returning id', [name])
        await tx.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`, [
          circleId,
          starter,
        ])
        if (teller) {
          const personId = await insertedId<PersonId>(
            tx,
            'insert into person (name, language) values ($1, $2) returning id',
            [teller.name, teller.language],
          )
          await addMember(tx, circleId, personId)
          await saveCallName(tx, { circleId, callerId: starter, personId, name: teller.callName })
        }
        return seeCircle(tx, starter, circleId)
      })
    },

    see: (viewer: PersonId, circleId: CircleId) => seeCircle(db, viewer, circleId),

    /** Every circle this person is in, oldest first. */
    async of(viewer: PersonId): Promise<Circle[]> {
      const mine = await db.query<{ id: CircleId }>(
        `select circle.id from circle join circle_member member on member.circle_id = circle.id
          where member.person_id = $1 and member.removed_at is null order by circle.created_at, circle.id`,
        [viewer],
      )
      return Promise.all(mine.map(({ id }) => seeCircle(db, viewer, id)))
    },

    ...createMembers(db, limits),
  }
}

export { createInvitations } from './invitations'
export type { Invitations, Joined } from './invitations'
export { createProfiles } from './profiles'
export type { Profiles } from './profiles'

export type Circles = ReturnType<typeof createCircles>

async function insertedId<Id>(db: DatabasePort, sql: string, params: readonly unknown[]): Promise<Id> {
  const [row] = await db.query<{ id: Id }>(sql, params)
  if (!row) throw new Error('An insert returned no id')
  return row.id
}
