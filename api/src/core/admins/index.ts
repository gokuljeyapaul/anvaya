import type { AdminCase, Input, PersonId } from '@anvaya/shared'
import type { Counting } from '../../access/counting'
import type { DatabasePort, SignInPort } from '../../integrations/ports'
import type { Messages } from '../messages'
import { isKeptFrom } from './case'
import { createClosures } from './closures'
import { createDeciding } from './deciding'
import type { DecidingNeeds } from './deciding'
import { createReading } from './reading'
import type { ReadingNeeds } from './reading'
import { readRecords } from './records'
import { createSessions } from './sessions'

export { createTellAdmins } from './opening'
export type { TellAdmins } from './opening'
export { endingAdminsToo } from './ending'

export interface AdminsNeeds extends DecidingNeeds, ReadingNeeds {
  /** Without any, everything else works. */
  admins?: readonly string[]
  signIn: Pick<SignInPort, 'emailOf'>
  messages: Pick<Messages, 'caseWaits'>
  counting: Pick<Counting, 'within'>
}

/** For each reason, so that nobody fills their inbox by disputing, or keeps a child case from being told about. */
const MESSAGES_A_DAY = 5

/**
 * The two who run Anvaya, and what waits for them. `can()` has never heard of them: they see one thing at a time, and
 * nothing around it. Owns: admin_case, admin_closure, admin_session, admin_record.
 */
export function createAdmins({ admins = [], ...others }: AdminsNeeds) {
  const needs = { ...others, admins }
  const { db, messages, counting } = needs
  return {
    sessions: createSessions(needs),
    reading: createReading(needs),
    closures: createClosures(needs),
    records: (admin: PersonId, paging: Input<'seeRecords'>) => readRecords(db, admin, paging),
    ...createDeciding(needs),

    /** Says to each of them that something waits, and nothing about it. */
    async tell(caseId: string): Promise<void> {
      const named = await db.query<{ id: PersonId; loginId: string; why: AdminCase['why']; since: string }>(
        `select person.id, login_id as "loginId", why, opened_at::text as since from admin_case, person
          where admin_case.id = $2 and person.id = any($1::uuid[]) and login_id is not null
            and not ${isKeptFrom('person.id')} order by person.id`,
        [admins, caseId],
      )
      for (const { id, loginId, why, since } of named) {
        const limit = { kind: `admin_message/${why}`, of: id, most: MESSAGES_A_DAY }
        await counting.within(
          [limit],
          () => messages.caseWaits({ key: `${caseId}/${since}/${id}`, loginId }),
          () => true,
        )
      }
    },
  }
}

export type Admins = ReturnType<typeof createAdmins>

/** Somebody who was here without a login turns out to have an account. */
export async function handOverCases(tx: DatabasePort, before: PersonId, now: PersonId): Promise<void> {
  await tx.query('update admin_case set author_id = $2 where author_id = $1', [before, now])
}
