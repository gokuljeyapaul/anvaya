import type { Circle, CircleId, Input, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { onceOnly } from '../../access/sent-once'
import type { Sending } from '../../access/sent-once'
import { mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'
import type { Checking, Which } from '../safety'
import type { Trash } from '../trash'
import { createMembers } from './members'
import { pin } from './pinning'
import { lockCircle, makePlace, mayBeInOneMore } from './places'
import type { CircleLimits } from './places'
import { findCircle, seeCircle, seeMember } from './see-circle'

export interface CirclesNeeds {
  db: DatabasePort
  limits: CircleLimits
  trash: Trash
  now: () => Date
  safety: Pick<Checking, 'mark' | 'settled'>
  background: (work: Promise<void>) => void
  report: (error: unknown) => void
}

const TODAY = `(now() at time zone 'utc')::date`

/**
 * People, circles and invitations.
 * Owns: person, circle, circle_member, call_name, invitation, member_confirmation.
 */
export function createCircles(needs: CirclesNeeds) {
  const { db, limits, safety, background, report } = needs
  return {
    /** Whoever starts it runs it. A first teller needs no login, and can also be added later. */
    async start(
      starter: PersonId,
      { name, teller }: Input<'startCircle'>,
      sending?: Sending,
    ): Promise<Circle | 'too_many_circles' | 'not_found'> {
      const start = async (tx: DatabasePort) => {
        if (!(await mayBeInOneMore(tx, starter, limits))) return null
        const circleId = await insertedId<CircleId>(
          tx,
          "insert into circle (name, wanted_name) values ('?', $1) returning id",
          [name],
        )
        const named: Which[] = [{ kind: 'circle', id: circleId }]
        await tx.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`, [
          circleId,
          starter,
        ])
        if (teller) {
          named.push({ kind: 'person', id: await makePlace(tx, starter, circleId, teller) })
        }
        for (const which of named) await safety.mark(tx, which, starter)
        return { id: circleId, named }
      }
      const started = await db.transaction(onceOnly(sending, start))
      if (!started) return 'too_many_circles'
      const { id, named } = started
      await safety.settled(...named)
      const circle = await findCircle(db, starter, id)
      // Gone again already: they closed it on another phone, or their account, and then they are signed out.
      if (!circle) await mustStillBeHere(db, starter)
      return circle ?? 'not_found'
    },

    see: (viewer: PersonId, circleId: CircleId) => seeCircle(db, viewer, circleId),
    /** Null when they aren't in it, or it was closed. */
    find: (viewer: PersonId, circleId: CircleId) => findCircle(db, viewer, circleId),
    /** Null when they aren't in it. */
    member: (viewer: PersonId, which: { circleId: CircleId; personId: PersonId }) => seeMember(db, viewer, which),

    /** For a core member. Null when they have stopped being one, or it has just been closed. */
    async rename(actor: PersonId, { circleId, name }: Input<'renameCircle'>): Promise<Circle | null> {
      const which = { kind: 'circle', id: circleId } as const
      const isRenamed = await db.transaction(async (tx) => {
        await lockCircle(tx, circleId)
        if (!(await isStillCore(tx, actor, circleId))) return false
        await tx.query('update circle set wanted_name = $2 where id = $1', [circleId, name])
        await safety.mark(tx, which, actor)
        return true
      })
      if (!isRenamed) return null
      await safety.settled(which)
      return findCircle(db, actor, circleId)
    },

    /** Noted at most once a day, and never who it was. Nobody waits for it. */
    noteOpened(circleId: CircleId): void {
      const note = db.query(`update circle set opened_on = ${TODAY} where id = $1 and opened_on < ${TODAY}`, [circleId])
      background(
        note.then(
          () => undefined,
          (error: unknown) => {
            report(new PlainError(`Opening a circle was not noted: ${kindOf(error)}`))
          },
        ),
      )
    },

    /** Every circle this person is in, oldest first. */
    async of(viewer: PersonId): Promise<Circle[]> {
      const mine = await db.query<{ id: CircleId }>(
        `select circle.id from circle join circle_member member on member.circle_id = circle.id
          where member.person_id = $1 and member.removed_at is null order by circle.created_at, circle.id`,
        [viewer],
      )
      return Promise.all(mine.map(({ id }) => seeCircle(db, viewer, id)))
    },

    pin: (personId: PersonId, circleIds: CircleId[]) => pin(db, personId, circleIds),

    ...createMembers(needs),
  }
}

export { closeCircle, createClosing } from './closing'
export type { Closing } from './closing'
export { forgetUnneeded } from './forgetting'
export { createInvitations } from './invitations'
export type { Invitations, Joined, JoinWith } from './invitations'
export { pinnedBy } from './pinning'
export type { CircleLimits } from './places'
export { createProfiles } from './profiles'
export type { Profiles } from './profiles'

export type Circles = ReturnType<typeof createCircles>

async function insertedId<Id>(db: DatabasePort, sql: string, params: readonly unknown[]): Promise<Id> {
  const [row] = await db.query<{ id: Id }>(sql, params)
  if (!row) throw new Error('An insert returned no id')
  return row.id
}
