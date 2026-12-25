import type { AdminCase, PersonId, SafetyCategory } from '@anvaya/shared'
import type { CheckedKind } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'
import type { SharedFile, Which } from '../safety'

/** Something as it was looked at, which may have changed since. */
export interface ForAdmins extends Which {
  author: PersonId | null
  content: string
  about: SafetyCategory | null
  words: string[]
  files: Pick<SharedFile, 'path' | 'kind'>[]
}
export type Why = AdminCase['why']
export interface TellAdmins {
  (tx: DatabasePort, thing: ForAdmins, why: Why): Promise<string>
  /** A case that was decided waits once more. */
  again: (tx: DatabasePort, caseId: string) => Promise<void>
}

/** Where something is shared, as SQL. Expects its id as $2. */
const CIRCLES: Record<CheckedKind, string> = {
  post: 'select circle_id from post_circle where post_id = $2',
  memory: 'select circle_id from memory_circle where memory_id = $2',
  letter: 'select circle_id from letter where id = $2',
  turn: 'select circle_id from thread join turn on turn.thread_id = thread.id where turn.id = $2',
  person: 'select circle_id from circle_member where person_id = $2 and removed_at is null',
  circle: 'select id from circle where id = $2',
  invitation: 'select circle_id from invitation where id = $2',
}
/** The one that counts most comes last. */
const WHYS: Why[] = ['disputed', 'reported', 'order', 'child']
/** These stay when the thing has gone. */
const OUTLIVES = `('order', 'child')`

/** One case for each thing and what it said, however many reasons there are. The thing and its check must be held. */
export function createTellAdmins(noteWaiting: (tx: DatabasePort, caseId: string) => Promise<void>): TellAdmins {
  const again = async (tx: DatabasePort, caseId: string) => {
    await tx.query(`update admin_case set decision = 'waiting', opened_at = now() where id = $1`, [caseId])
    await noteWaiting(tx, caseId)
  }
  const tell = async (tx: DatabasePort, { kind, id, author, content, about, words, files }: ForAdmins, why: Why) => {
    const [before] = await tx.query<Pick<AdminCase, 'why' | 'decision'>>(
      'select why, decision from admin_case where thing_id = $1 and content = $2',
      [id, content],
    )
    const [kept] = why === 'child' ? await findChildCase(tx, id, words, files) : []
    const [opened] = await tx.query<{ id: string }>(
      `insert into admin_case (kind, thing_id, content, author_id, why, about, child_case_id, check_id, reported_by, circle_ids, file_kinds)
       select $1, $2::uuid, $3, $4, $5, $6, $7, case when $5 not in ${OUTLIVES} then looked.id end,
              array(select by_id from report where check_id = looked.id and by_id is not null), array(${CIRCLES[kind]}), $9::text[]
         from (select 1) one left join safety_check looked on looked.thing_id = $2::uuid
       on conflict (thing_id, content) do update
         set why = case when array_position($8::text[], excluded.why) > array_position($8::text[], admin_case.why)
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
    return opened.id
  }
  return Object.assign(tell, { again })
}

/** Whoever takes an order knows of it. That it is about a child is news, also about what they had let through. */
function isNews(why: Why, before?: Pick<AdminCase, 'why' | 'decision'>): boolean {
  if (!before || why !== 'child') return !before && why !== 'order'
  return before.decision === 'open' || (before.decision === 'waiting' && before.why !== 'child')
}

const findChildCase = (tx: DatabasePort, id: string, words: string[], files: { path: string }[]) =>
  tx.query<{ id: string }>(
    `select id from child_case where thing_id = $1 and words is not distinct from $2 and paths = $3::text[]`,
    [id, words.join('\n\n') || null, files.map(({ path }) => path)],
  )
