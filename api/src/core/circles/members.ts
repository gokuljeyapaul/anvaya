import type { CircleId, Input, Member, PersonId, Role } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { endLinksTo, peopleIn, startAnew, tellNew, whileWatched } from '../../access/sight'
import type { Seen } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { isStillIn } from '../../access/still-in'
import { forgetChildrenOf, takeChildrenAlong } from '../children'
import { stopLetters } from '../letters'
import type { Checking, Which } from '../safety'
import { forgetWaitingOf } from '../sharing'
import { forgetWaitingQuestionsOf, stopLinksOf } from '../stories'
import { forgetTagsIn } from '../tags'
import { forgetSeenIn } from '../timelines'
import type { Trash } from '../trash'
import { endVoiceIn } from '../voices'
import { hasRoom, lockCircle, makePlace, saveCallName, saveConfirmation } from './places'
import type { CircleLimits } from './places'
import { wantCity } from './profiles'
import { seeMember } from './see-circle'

type Refused = 'not_found' | 'invalid_request' | 'last_core_member'
export type Removed = 'removed' | Refused
export type Related = Member | 'not_found' | 'invalid_request'
export type MemberChanged = Member | Refused | 'must_join_first' | 'core_full'

export interface MembersNeeds {
  db: DatabasePort
  limits: CircleLimits
  trash: Trash
  now: () => Date
  safety: Pick<Checking, 'mark' | 'settled'>
  background: (work: Promise<void>) => void
}

/** Who runs a circle, who somebody is, and who goes. Every change locks the circle first. */
export function createMembers({ db, limits, trash, now, safety, background }: MembersNeeds) {
  /** Their voice goes with them, so files may have to go too. */
  async function andTheirFiles(change: Promise<Removed>): Promise<Removed> {
    const removed = await change
    background(trash.empty())
    return removed
  }

  return {
    /** Somebody without an account. */
    async add(
      actor: PersonId,
      { circleId, ...about }: Input<'addMember'>,
    ): Promise<Member | 'not_found' | 'circle_full'> {
      const added = await db.transaction(async (tx) => {
        await lockCircle(tx, circleId)
        if (!(await isStillCore(tx, actor, circleId))) return 'not_found'
        if (!(await hasRoom(tx, circleId, limits))) return 'circle_full'
        const which = { kind: 'person', id: await makePlace(tx, actor, circleId, about) } as const
        await safety.mark(tx, which, actor)
        return which
      })
      if (typeof added === 'string') return added
      await safety.settled(added)
      return (await seeMember(db, actor, { circleId, personId: added.id })) ?? 'not_found'
    },

    /** Everything that was sent, or nothing. So whatever could refuse comes before the first change. */
    async change(actor: PersonId, { circleId, personId, ...asked }: Input<'changeMember'>): Promise<MemberChanged> {
      const which = { kind: 'person', id: personId } as const
      const isRead = asked.name !== undefined || Boolean(asked.city)
      const changed = await db.transaction<MemberChanged>(async (tx) => {
        await lockCircle(tx, circleId)
        if (!(await isStillCore(tx, actor, circleId))) return 'not_found'
        const member = await findMember(tx, circleId, personId)
        if (!member) return 'not_found'
        const role = asked.role === member.role ? undefined : asked.role
        const refused = role && (await whyNotRole(tx, circleId, member, role))
        if (refused) return refused
        if (!(await saveAbout(tx, personId, asked))) return 'invalid_request'
        if (isRead) await safety.mark(tx, which, actor)
        if (role) await saveRole(tx, { circleId, personId, role, now: now() })
        return (await seeMember(tx, actor, { circleId, personId })) ?? 'not_found'
      })
      if (typeof changed === 'string' || !isRead) return changed
      await safety.settled(which)
      return (await seeMember(db, actor, { circleId, personId })) ?? 'not_found'
    },

    /** What they call somebody, and "Yes, that's them" or "Not them" of someone who was here before they joined. */
    async relate(viewer: PersonId, input: Input<'changeRelationship'>): Promise<Related> {
      const { circleId, personId, isThem, callName } = input
      let greeted: Which[] = []
      const related = await db.transaction<Related>(async (tx) => {
        // While the circle is held it can't close, so a letter is either opened here or never delivered.
        if (!(await isStillIn(tx, viewer, [circleId]))) return 'not_found'
        if (!(await findMember(tx, circleId, personId))) return 'not_found'
        if (personId === viewer) return 'invalid_request'
        if (isThem !== undefined) {
          if (!(await couldBeSomebodyElse(tx, circleId, personId))) return 'invalid_request'
          await whileWatched(tx, await whatIsBetween(tx, { circleId, viewer, personId, now: now() }), () =>
            saveConfirmation(tx, { circleId, personId, saidBy: viewer, isThem }),
          )
        }
        if (callName !== undefined) await saveCallName(tx, { circleId, callerId: viewer, personId, name: callName })
        if (callName !== undefined) greeted = await questionsStillOpen(tx, { circleId, viewer, personId })
        for (const which of greeted) await safety.mark(tx, which)
        return (await seeMember(tx, viewer, { circleId, personId })) ?? 'not_found'
      })
      if (typeof related !== 'string') await safety.settled(...greeted)
      return related
    },

    /** Ends their access at once. */
    remove(actor: PersonId, { circleId, personId }: Input<'removeMember'>): Promise<Removed> {
      const change = db.transaction<Removed>(async (tx) => {
        await lockCircle(tx, circleId)
        if (!(await isStillCore(tx, actor, circleId))) return 'not_found'
        return (await end(tx, circleId, personId)) ?? 'invalid_request'
      })
      return andTheirFiles(change)
    },

    leave(personId: PersonId, circleId: CircleId): Promise<Removed> {
      const change = db.transaction<Removed>(async (tx) => {
        await lockCircle(tx, circleId)
        return (await end(tx, circleId, personId)) ?? 'not_found'
      })
      return andTheirFiles(change)
    },
  }

  /** Null when they aren't in the circle. */
  async function end(tx: DatabasePort, circleId: CircleId, personId: PersonId): Promise<Removed | null> {
    const member = await findMember(tx, circleId, personId)
    if (!member) return null
    const refused = await whyStay(tx, circleId, member)
    if (refused) return refused
    await startAnew(tx, [personId])
    await tx.query('update circle_member set removed_at = now(), pin = null where circle_id = $1 and person_id = $2', [
      circleId,
      personId,
    ])
    await endInvitations(tx, circleId, personId)
    await forgetSeenIn(tx, circleId, personId)
    await takeChildrenAlong(tx, circleId, { person: personId, now: now() })
    await forgetTagsIn(tx, circleId, personId)
    await forgetWaitingQuestionsOf(tx, trash, personId, circleId)
    await forgetWaitingOf(tx, personId, circleId)
    await stopLetters(tx, { circleId, personId, now: now() })
    await endVoiceIn(tx, trash, personId, circleId)
    await stopLinksOf(tx, personId, circleId)
    await takeFaceFrom(tx, circleId, personId)
    return 'removed'
  }

  async function whyNotRole(tx: DatabasePort, circleId: CircleId, member: Found, role: Role) {
    if (role === 'member') return whyStay(tx, circleId, member)
    if (!member.joined) return 'must_join_first'
    return (await countCore(tx, circleId)) >= limits.core ? 'core_full' : null
  }
}

export type Members = ReturnType<typeof createMembers>

/** All that "Yes, that's them" or "Not them" opens or closes: what the two said and wrote to each other, and their voices. */
async function whatIsBetween(
  tx: DatabasePort,
  { circleId, viewer, personId, now }: { circleId: CircleId; viewer: PersonId; personId: PersonId; now: Date },
): Promise<Seen[]> {
  const between = await tx.query<{ kind: 'turn' | 'letter' | 'reading'; id: string }>(
    `select distinct on (thread.id) 'turn' as kind, turn.id from thread join turn on turn.thread_id = thread.id
      where circle_id = $1 and (asked_by, teller_id) in (($2, $3), ($3, $2))
     union all
     select 'letter', letter.id from letter join letter_delivery on letter_id = letter.id
      where circle_id = $1 and (from_id, person_id) in (($2, $3), ($3, $2))
     union all
     select 'reading', id from reading where circle_id = $1 and voice_of in ($2, $3)`,
    [circleId, viewer, personId],
  )
  return between.map(({ kind, id }) => (kind === 'letter' ? { kind, id, now } : { kind, id }))
}

/** Whoever stays sees them no longer, so their list of people is asked for again. */
async function takeFaceFrom(tx: DatabasePort, circleId: CircleId, personId: PersonId): Promise<void> {
  const others = await peopleIn(tx, [circleId])
  const faces = await tx.query<{ path: string }>(
    'select path from media join person on person.picture_id = media.id where person.id = $1',
    [personId],
  )
  endLinksTo(
    tx,
    others,
    faces.map(({ path }) => path),
  )
  await tellNew(tx, others)
}

/** A private link greets them by that name, and shows it to whoever holds the link. */
function questionsStillOpen(
  tx: DatabasePort,
  { circleId, viewer, personId }: { circleId: CircleId; viewer: PersonId; personId: PersonId },
): Promise<Which[]> {
  return tx.query<Which>(
    `select 'turn' as kind, turn.id from turn join thread on thread.id = turn.thread_id
      where thread.circle_id = $1 and thread.asked_by = $2 and thread.teller_id = $3 and turn.kind = 'question'
        and exists (select 1 from link where link.thread_id = thread.id and used_at is null
                       and cancelled_at is null and expires_at > now())
      order by turn.id`,
    [circleId, viewer, personId],
  )
}

async function saveRole(
  tx: DatabasePort,
  { circleId, personId, role, now }: { circleId: CircleId; personId: PersonId; role: Role; now: Date },
): Promise<void> {
  await tx.query('update circle_member set role = $3 where circle_id = $1 and person_id = $2', [
    circleId,
    personId,
    role,
  ])
  // Only their own screens show other buttons now.
  await tellNew(tx, [personId])
  if (role === 'core') return
  await endInvitations(tx, circleId, personId)
  await forgetChildrenOf(tx, circleId, { person: personId, now })
  await stopLinksOf(tx, personId, circleId)
}

async function couldBeSomebodyElse(tx: DatabasePort, circleId: CircleId, personId: PersonId): Promise<boolean> {
  const asked = await tx.query(
    `select 1 from circle_member member join person on person.id = member.person_id
      where member.circle_id = $1 and member.person_id = $2
        and member.removed_at is null and member.was_here_before and person.login_id is not null`,
    [circleId, personId],
  )
  return asked.length > 0
}

/** For someone who hasn't joined: whoever has says it themselves, and then this is false. */
async function saveAbout(
  tx: DatabasePort,
  personId: PersonId,
  { name, language, city, timeZone }: Omit<Input<'changeMember'>, 'circleId' | 'personId' | 'role'>,
): Promise<boolean> {
  if ([name, language, city].every((one) => one === undefined)) return true
  const changed = await tx.query(
    `update person set wanted_name = coalesce($2, wanted_name), language = coalesce($3, language),
            time_zone = case when $4::boolean then $5 else time_zone end
      where id = $1 and login_id is null returning 1`,
    [personId, name ?? null, language ?? null, city !== undefined, timeZone ?? null],
  )
  if (changed.length > 0 && city !== undefined) await wantCity(tx, personId, city)
  return changed.length > 0
}

type Found = Pick<Member, 'role' | 'joined'>

/** For good: getting the right to invite back doesn't open them again. */
async function endInvitations(tx: DatabasePort, circleId: CircleId, invitedBy: PersonId): Promise<void> {
  await tx.query(
    `update invitation set expires_at = now()
      where circle_id = $1 and invited_by = $2 and joined_at is null and declined_at is null and expires_at > now()`,
    [circleId, invitedBy],
  )
}

/** A circle always keeps someone to run it. */
async function whyStay(tx: DatabasePort, circleId: CircleId, { role }: Found) {
  return role === 'core' && (await countCore(tx, circleId)) === 1 ? 'last_core_member' : null
}

async function countCore(tx: DatabasePort, circleId: CircleId): Promise<number> {
  const core = await tx.query(
    `select 1 from circle_member where circle_id = $1 and role = 'core' and removed_at is null`,
    [circleId],
  )
  return core.length
}

async function findMember(tx: DatabasePort, circleId: CircleId, personId: PersonId): Promise<Found | null> {
  const [member] = await tx.query<Found>(
    `select member.role, person.login_id is not null as joined
       from circle_member member join person on person.id = member.person_id
      where member.circle_id = $1 and member.person_id = $2 and member.removed_at is null`,
    [circleId, personId],
  )
  return member ?? null
}
