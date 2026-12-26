import type { ChildId, CircleId, Input, Parent, ParentRequest, PersonId } from '@anvaya/shared'
import { allowedCircles, IS_HEARD, isAllowedIn, isParentOf, KEEPS_PLACE } from '../../access/children-here'
import { nameFor } from '../../access/safe'
import { tellNew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { named } from '../named'
import { takeBackYes } from './ending'
import { forgetChildren, stepBackFrom } from './forgetting'
import { changeChild } from './holding'
import { hasRoom } from './profiles'

/** With whoever was asked. */
const MOST = 2

interface Same {
  childId: ChildId
}

/** Who looks after a child. Each says it for themselves, and nobody can put another out. Owns: guardian. */
export function createParents(db: DatabasePort, now: () => Date) {
  return {
    of: (viewer: PersonId, childId: ChildId): Promise<Parent[]> =>
      db.query<Parent>(
        `select person.id as "personId", ${nameFor('person', '$2')} as name, guardian.agreed_at is not null as "hasAgreed"
           from guardian join person on person.id = guardian.person_id
          where guardian.child_id = $1 order by guardian.agreed_at nulls last, guardian.created_at, person.id`,
        [childId, viewer],
      ),

    requestsFor: (person: PersonId): Promise<ParentRequest[]> =>
      db.query<ParentRequest>(
        `select child.id as "childId", child.name, ${named('asker')} as "askedBy",
                (select coalesce(json_agg(json_build_object('circleId', circle.id, 'isClosed', circle.shut_at is not null,
                                            'name', case when circle.shut_at is null or ${WAS_THERE} then circle.name end)
                                          order by circle.created_at, circle.id), '[]')
                   from circle where circle.id in (select circle_id from child_circle where child_id = child.id)
                    and ${isAllowedIn('child.id', 'circle.id')}) as circles
           from guardian join child on child.id = guardian.child_id join person asker on asker.id = guardian.asked_by
          where guardian.person_id = $1 and ${IS_HEARD} order by guardian.created_at, child.id`,
        [person],
      ),

    /** Whoever is asked hears of it only here. Whoever blocked the one who asks hears nothing, and nobody says so. */
    ask: (by: PersonId, { childId, personId }: Input<'askParent'>): Promise<'asked' | NotAsked> =>
      changeChild(
        db,
        { childId, person: by },
        (tx) => sharedCircles(tx, by, personId),
        async (tx) => {
          const refused = await whyNotAsk(tx, by, { childId, personId })
          if (refused === 'already') return 'asked'
          if (refused) return refused
          await tx.query('insert into guardian (child_id, person_id, asked_by) values ($1, $2, $3)', [
            childId,
            personId,
            by,
          ])
          if (await isAsked(tx, personId, childId)) await tellNew(tx, [personId])
          return 'asked'
        },
      ),

    /** Not once they have said yes. */
    takeBackAsking: (
      by: PersonId,
      { childId, personId }: Input<'takeBackAsking'>,
    ): Promise<'taken_back' | 'not_found'> =>
      changeChild(db, { childId, person: by }, none, async (tx) => {
        if (!(await isParentOf(tx, by, childId))) return 'not_found'
        const wasHeard = await isAsked(tx, personId, childId)
        const asked = await tx.query(
          'delete from guardian where child_id = $1 and person_id = $2 and agreed_at is null returning 1',
          [childId, personId],
        )
        if (wasHeard) await tellNew(tx, [personId])
        return asked.length > 0 ? 'taken_back' : 'not_found'
      }),

    /** Said twice, it is one yes, and the second changes no circle. */
    async become(
      person: PersonId,
      { childId, circleIds }: Input<'becomeParent'>,
    ): Promise<'agreed' | 'not_found' | 'children_full'> {
      if (await isParentOf(db, person, childId)) return 'agreed'
      if (!(await isAsked(db, person, childId))) return 'not_found'
      return changeChild(
        db,
        { childId, person },
        (tx) => askerCircles(tx, person, childId),
        async (tx) => {
          if (!(await isAsked(tx, person, childId))) return 'not_found'
          const allowed = await allowedCircles(tx, childId)
          if (circleIds.some((id) => !allowed.includes(id))) return 'not_found'
          if (!(await hasRoom(tx, person))) return 'children_full'
          await tx.query('update guardian set agreed_at = now() where child_id = $1 and person_id = $2', [
            childId,
            person,
          ])
          const others = allowed.filter((id) => !circleIds.includes(id))
          const waiting = await closedOf(tx, others)
          await tx.query(
            `insert into child_circle (child_id, circle_id, person_id, has_answered)
             select $1, id, $3, not id = any($4::uuid[]) from unnest($2::uuid[]) as home (id)`,
            [childId, allowed, person, waiting],
          )
          // One that is closed for now ends nothing: what is there waits for their answer.
          for (const circleId of others.filter((id) => !waiting.includes(id))) {
            await takeBackYes(tx, { childId, circleId, now: now() }, person)
          }
          await tellNew(tx, await parentsOf(tx, childId))
          return 'agreed'
        },
      )
    },

    /** The end of a yes, or a no to being asked. Whoever has to be asked again can't use an old yes. */
    async stepBack(person: PersonId, { childId }: Same): Promise<'stepped_back' | 'not_found' | 'last_parent'> {
      if (!(await isParentOf(db, person, childId)) && !(await isAsked(db, person, childId))) return 'not_found'
      return changeChild(db, { childId, person }, none, async (tx) => {
        if (await isParentOf(tx, person, childId)) {
          if ((await parentsOf(tx, childId)).length === 1) return 'last_parent'
          await stepBackFrom(tx, childId, { person, now: now() })
        } else if (await isAsked(tx, person, childId)) {
          await tx.query('delete from guardian where child_id = $1 and person_id = $2', [childId, person])
        } else return 'not_found'
        await tellNew(tx, await parentsOf(tx, childId))
        return 'stepped_back'
      })
    },

    /** What was posted or sent for them stays the adult's own. Only for the one parent that a child has. */
    remove: (person: PersonId, { childId }: Same): Promise<'removed' | 'not_found' | 'not_only_parent'> =>
      changeChild(db, { childId, person }, none, async (tx) => {
        if (!(await isParentOf(tx, person, childId))) return 'not_found'
        if ((await parentsOf(tx, childId)).length > 1) return 'not_only_parent'
        await forgetChildren(tx, [{ id: childId }])
        return 'removed'
      }),
  }
}

/** As SQL over `circle` and `guardian`: whoever is asked was in it when it closed, so its name is nothing new to them. */
const WAS_THERE = `exists (select 1 from circle_member place
  where place.circle_id = circle.id and place.person_id = guardian.person_id and ${KEEPS_PLACE})`

/** Those of them that an admin has closed for now. */
const closedOf = (tx: DatabasePort, circles: CircleId[]) =>
  idsOf<CircleId>(tx, 'select id from circle where id = any($1::uuid[]) and shut_at is not null', [circles])

type NotAsked = 'not_found' | 'must_join_first' | 'parents_full'
const none = () => Promise.resolve([])

/** Somebody else in a circle with whoever asks, who has an account. */
async function whyNotAsk(
  tx: DatabasePort,
  by: PersonId,
  { childId, personId }: Input<'askParent'>,
): Promise<NotAsked | 'already' | null> {
  if (!(await isParentOf(tx, by, childId)) || personId === by) return 'not_found'
  const all = await tx.query<{ id: PersonId }>('select person_id as id from guardian where child_id = $1', [childId])
  if (all.some(({ id }) => id === personId)) return 'already'
  if ((await sharedCircles(tx, by, personId)).length === 0) return 'not_found'
  if (all.length >= MOST) return 'parents_full'
  const joined = await tx.query('select 1 from person where id = $1 and login_id is not null for key share', [personId])
  return joined.length === 0 ? 'must_join_first' : null
}

async function isAsked(db: DatabasePort, person: PersonId, childId: ChildId): Promise<boolean> {
  const asked = await db.query(`select 1 from guardian where child_id = $1 and person_id = $2 and ${IS_HEARD}`, [
    childId,
    person,
  ])
  return asked.length > 0
}

const idsOf = async <Id>(tx: DatabasePort, sql: string, params: (string | string[])[]) =>
  (await tx.query<{ id: Id }>(sql, params)).map(({ id }) => id)

const parentsOf = (tx: DatabasePort, childId: ChildId) =>
  idsOf<PersonId>(tx, 'select person_id as id from guardian where child_id = $1 and agreed_at is not null', [childId])

const sharedCircles = (tx: DatabasePort, one: PersonId, other: PersonId) =>
  idsOf<CircleId>(
    tx,
    `select mine.circle_id as id from circle_member mine join circle_member theirs on theirs.circle_id = mine.circle_id
      where mine.person_id = $1 and theirs.person_id = $2 and mine.removed_at is null and theirs.removed_at is null`,
    [one, other],
  )

/** Where the two are together, so that neither goes from there meanwhile. */
async function askerCircles(tx: DatabasePort, person: PersonId, childId: ChildId): Promise<CircleId[]> {
  const [asker] = await idsOf<PersonId>(
    tx,
    'select asked_by as id from guardian where child_id = $1 and person_id = $2 and asked_by is not null',
    [childId, person],
  )
  return asker ? sharedCircles(tx, person, asker) : []
}
