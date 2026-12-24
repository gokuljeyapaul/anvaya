import type { Circle, CircleId, Input, Member, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/**
 * People, circles, relationships and invitations.
 * Owns: person, circle, circle_member, relationship, call_name, invitation.
 */
export function createCircles(db: DatabasePort) {
  return {
    /** Makes a circle with its organiser and a first teller, who needs no login. */
    start(organiser: PersonId, { name, teller }: Input<'startCircle'>): Promise<Circle> {
      return db.transaction(async (tx) => {
        const circleId = await insertedId<CircleId>(tx, 'insert into circle (name) values ($1) returning id', [name])
        const tellerId = await insertedId<PersonId>(
          tx,
          'insert into person (name, language) values ($1, $2) returning id',
          [teller.name, teller.language],
        )
        await tx.query(
          `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'organiser'), ($1, $3, 'member')`,
          [circleId, organiser, tellerId],
        )
        await tx.query('insert into call_name (circle_id, caller_id, person_id, name) values ($1, $2, $3, $4)', [
          circleId,
          organiser,
          tellerId,
          teller.callName,
        ])
        return see(tx, organiser, circleId)
      })
    },

    see: (viewer: PersonId, circleId: CircleId) => see(db, viewer, circleId),

    /** Every circle this person is in, oldest first. */
    async of(viewer: PersonId): Promise<Circle[]> {
      const mine = await db.query<{ id: CircleId }>(
        `select circle.id from circle join circle_member member on member.circle_id = circle.id
          where member.person_id = $1 and member.removed_at is null order by circle.created_at, circle.id`,
        [viewer],
      )
      return Promise.all(mine.map(({ id }) => see(db, viewer, id)))
    },

    /** Ends their access at once. False for the organiser, or someone who isn't in the circle. */
    async remove({ circleId, personId }: Input<'removeMember'>): Promise<boolean> {
      const removed = await db.query(
        `update circle_member set removed_at = now()
          where circle_id = $1 and person_id = $2 and role <> 'organiser' and removed_at is null returning 1`,
        [circleId, personId],
      )
      return removed.length === 1
    },
  }
}

export { createInvitations } from './invitations'
export type { Invitations, Joined } from './invitations'

export type Circles = ReturnType<typeof createCircles>

/** The circle as one person sees it: names like "Appa" belong to whoever is looking. */
async function see(db: DatabasePort, viewer: PersonId, circleId: CircleId): Promise<Circle> {
  const [circle] = await db.query<{ name: string }>('select name from circle where id = $1', [circleId])
  if (!circle) throw new Error('A circle disappeared while being read')

  const members = await db.query<Member>(
    `select person.id, person.name, person.language, person.login_id is not null as joined,
            member.role, called.name as "callName"
       from circle_member member
       join person on person.id = member.person_id
       left join call_name called
         on called.circle_id = member.circle_id and called.person_id = member.person_id and called.caller_id = $2
      where member.circle_id = $1 and member.removed_at is null
      order by member.role desc, person.name, person.id`,
    [circleId, viewer],
  )
  return { id: circleId, name: circle.name, members }
}

async function insertedId<Id>(db: DatabasePort, sql: string, params: readonly unknown[]): Promise<Id> {
  const [row] = await db.query<{ id: Id }>(sql, params)
  if (!row) throw new Error('An insert returned no id')
  return row.id
}
