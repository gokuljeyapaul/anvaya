import type { AdminCase, PersonId, SafetyCategory } from '@anvaya/shared'
import { isOvertaken } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import { circlesOf, ownWords } from '../safety'
import type { SharedFile, Which } from '../safety'

/** Something as it was looked at, which may have changed since. */
export interface ForAdmins extends Which {
  author: PersonId | null
  content: string
  about: SafetyCategory | null
  words: string[]
  besides?: string[]
  files: Pick<SharedFile, 'path' | 'kind'>[]
}
export type Why = AdminCase['why']
export interface TellAdmins {
  (tx: DatabasePort, thing: ForAdmins, why: Why): Promise<string>
  /** A case that was decided waits once more. */
  again: (tx: DatabasePort, caseId: string) => Promise<void>
}

/** The one that counts most comes last. */
const WHYS: Why[] = ['disputed', 'reported', 'order', 'child']
/** These stay when the thing has gone. */
const OUTLIVES = `('order', 'child')`

/** One case for each thing and what it said, however many reasons there are. The thing and its check must be held. */
export function createTellAdmins(noteWaiting: (tx: DatabasePort, caseId: string) => Promise<void>): TellAdmins {
  // Not the time its transaction began: a no may have been given while it waited for the thing.
  const again = async (tx: DatabasePort, caseId: string) => {
    await tx.query(
      `update admin_case set decision = 'waiting', version = version + 1, opened_at = clock_timestamp() where id = $1`,
      [caseId],
    )
    await noteWaiting(tx, caseId)
  }
  const tell = async (tx: DatabasePort, { kind, id, author, content, about, files, ...said }: ForAdmins, why: Why) => {
    const [before] = await tx.query<Pick<AdminCase, 'why' | 'decision'>>(
      'select why, decision from admin_case where thing_id = $1 and content = $2',
      [id, content],
    )
    const [kept] = why === 'child' ? await findChildCase(tx, id, ownWords(said), files) : []
    const [opened] = await tx.query<{ id: string }>(
      `insert into admin_case (kind, thing_id, content, author_id, why, about, child_case_id, check_id, reported_by, circle_ids, file_kinds, guardian_ids)
       select $1, $2::uuid, $3, $4, $5, $6, $7, case when $5 not in ${OUTLIVES} then looked.id end,
              coalesce(looked.reporters, '{}'), array(${circlesOf({ kind }, '$2')}), $9::text[],
              array(${GUARDIANS})
         from (select 1) one left join safety_check looked on looked.thing_id = $2::uuid
       on conflict (thing_id, content) do update
         set version = admin_case.version + 1,
             why = case when array_position($8::text[], excluded.why) > array_position($8::text[], admin_case.why)
                        then excluded.why else admin_case.why end,
             about = coalesce(admin_case.about, excluded.about),
             child_case_id = coalesce(admin_case.child_case_id, excluded.child_case_id),
             check_id = case when excluded.why not in ${OUTLIVES} then admin_case.check_id end,
             reported_by = admin_case.reported_by || excluded.reported_by,
             author_id = case when excluded.why = 'order' then excluded.author_id else admin_case.author_id end
       returning id`,
      [kind, id, content, author, why, about, kept?.id ?? null, WHYS, files.map((file) => file.kind)],
    )
    if (!opened) throw new Error('An insert returned no case')
    if (isNews(why, before)) await again(tx, opened.id)
    // Its author has gone back to what it said before, so that is what an admin is asked about.
    else if (why === 'child' && before?.decision === 'waiting') {
      await tx.query(
        `update admin_case set opened_at = clock_timestamp(), version = version + 1 where id = $1 and ${isOvertaken}`,
        [opened.id],
      )
    }
    return opened.id
  }
  return Object.assign(tell, { again })
}

/** Of the child that it was made for, also of an answer or a side to what was asked for that child. */
const GUARDIANS = `select guardian_id from child where id in (
  select child_id from post where id = $2::uuid union select child_id from letter where id = $2::uuid
  union select asked.child_id from turn asked join thread on thread.id = asked.thread_id
         where gathering_id in (select gathering_id from thread
                                 where id = $2::uuid or id = (select thread_id from turn where id = $2::uuid)))`

/** Whoever takes an order knows of it. That it is about a child is news, whatever was decided before. */
function isNews(why: Why, before?: Pick<AdminCase, 'why' | 'decision'>): boolean {
  if (!before || why !== 'child') return !before && why !== 'order'
  return before.decision === 'open' || before.why !== 'child'
}

const findChildCase = (tx: DatabasePort, id: string, words: string[], files: { path: string }[]) =>
  tx.query<{ id: string }>(
    `select id from child_case where thing_id = $1 and words is not distinct from $2 and paths = $3::text[]`,
    [id, words.join('\n\n') || null, files.map(({ path }) => path)],
  )
