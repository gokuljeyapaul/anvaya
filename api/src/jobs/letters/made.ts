import type { Language, LetterDraft, LetterDraftId, LetterId, LetterTranslation, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

export type LetterSource = 'speech' | 'pages'

export interface Made<Status = LetterDraft['status']> {
  status: Status
  text: string | null
  doubtful: string[]
  /** It could be looked at again now. */
  isDue: boolean
}

/** Expects `job` and `made` to be joined, each at most once. */
const MADE = `case when made.id is not null then 'ready'
                   when job.status in ('waiting', 'running') then 'waiting'
                   else coalesce(job.status, 'failed') end as status,
  made.text, coalesce(made.doubtful, '{}') as doubtful,
  coalesce(job.status in ('waiting', 'daily_limit') and job.wait_until <= now(), false) as "isDue"`

/** Only a recording can be too long. */
type Translated = Made<LetterTranslation['status']>

const NOTHING: Translated = { status: 'failed', text: null, doubtful: [], isDue: false }

export async function beginDraft(tx: DatabasePort, draftId: LetterDraftId, source: LetterSource): Promise<void> {
  const kind = source === 'speech' ? 'dictate' : 'read_pages'
  await tx.query('insert into letter_job (kind, draft_id) values ($1, $2)', [kind, draftId])
}

export async function madeForDraft(db: DatabasePort, draftId: LetterDraftId): Promise<Made> {
  const [found] = await db.query<Made>(
    `select ${MADE} from letter_draft draft
       left join letter_job job on job.draft_id = draft.id
       left join letter_made made on made.draft_id = draft.id
      where draft.id = $1`,
    [draftId],
  )
  return found ?? NOTHING
}

/** Before these drafts go. What Sarvam still has of them is forgotten later. The drafts must be locked by now. */
export async function stopDrafts(tx: DatabasePort, draftIds: string[]): Promise<void> {
  await tx.query('select 1 from letter_job where draft_id = any($1::uuid[]) order by id for update', [draftIds])
  await tx.query(
    `with stopped as (delete from letter_job where draft_id = any($1::uuid[]) returning kind, external_id)
     insert into letter_job (kind, external_id)
     select 'forget', external_id from stopped where kind = 'dictate' and external_id is not null`,
    [draftIds],
  )
}

/**
 * A letter in another language. Asks for it if nobody has, so it is paid for once however many want it. While somebody
 * else's share of the day is used up, it goes over to whoever asks now.
 * Its writer must have allowed AI, and can't change their mind until the transaction ends. Null when the letter
 * has just gone.
 */
export async function askForTranslation(
  tx: DatabasePort,
  { letterId, language, askedBy }: { letterId: LetterId; language: Language; askedBy: PersonId },
): Promise<Translated | null> {
  // Whoever saves one holds the letter too. So it is either still being made, or already there.
  const held = await tx.query('select 1 from letter where id = $1 for no key update', [letterId])
  if (held.length === 0) return null
  await tx.query(
    `insert into letter_job (kind, letter_id, language, asked_by)
     select 'translate', $1, $2, $3 where not exists (
       select 1 from letter_made where letter_id = $1 and language = $2)
     on conflict (letter_id, language) do update set asked_by = $3, status = 'waiting', wait_until = now()
       where letter_job.status = 'daily_limit' and letter_job.asked_by is distinct from $3`,
    [letterId, language, askedBy],
  )
  return (await translationOf(tx, letterId, language)) ?? NOTHING
}

/** Only looks. Null when nobody has asked for it, or it was forgotten since. */
export async function translationOf(
  db: DatabasePort,
  letterId: LetterId,
  language: Language,
): Promise<Translated | null> {
  const [found] = await db.query<Translated>(
    `select ${MADE} from letter
       left join letter_job job on job.letter_id = letter.id and job.language = $2
       left join letter_made made on made.letter_id = letter.id and made.language = $2
      where letter.id = $1 and coalesce(job.id, made.id) is not null`,
    [letterId, language],
  )
  return found ?? null
}

/**
 * Their writer no longer allows AI. The letters stay, in their own words. Waits for nobody: a row somebody else holds
 * is going with its letter, or its work stops by itself.
 */
export async function forgetTranslationsOf(tx: DatabasePort, writer: PersonId): Promise<void> {
  for (const table of ['letter_made', 'letter_job']) {
    await tx.query(
      `delete from ${table} where id in (
         select made.id from ${table} made join letter on letter.id = made.letter_id
          where letter.from_id = $1 for update of made skip locked)`,
      [writer],
    )
  }
}
