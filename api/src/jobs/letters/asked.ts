import type { Language, LetterDraftId, LetterId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

export interface DraftForAi {
  writer: PersonId
  language: Language
  /** In the order they were given. */
  paths: string[]
}

export interface LetterForAi {
  writer: PersonId
  text: string
  from: Language
}

const ALLOWED = `consent on consent.kind = 'ai_processing' and consent.granted and consent.person_id`

/** Null when it is gone, or its writer doesn't allow AI any more. */
export async function draftForAi(db: DatabasePort, draftId: LetterDraftId): Promise<DraftForAi | null> {
  const [draft] = await db.query<DraftForAi>(
    `select draft.writer_id as writer, draft.language, array(
              select media.path from letter_draft_media join media on media.id = media_id
               where draft_id = draft.id order by place) as paths
       from letter_draft draft join ${ALLOWED} = draft.writer_id
      where draft.id = $1`,
    [draftId],
  )
  return draft ?? null
}

/** The same, for a letter to be translated. */
export async function letterForAi(db: DatabasePort, letterId: LetterId): Promise<LetterForAi | null> {
  const [letter] = await db.query<LetterForAi>(
    `select letter.from_id as writer, letter.text, coalesce(letter.language, person.language) as "from"
       from letter join person on person.id = letter.from_id join ${ALLOWED} = letter.from_id
      where letter.id = $1 and letter.text is not null`,
    [letterId],
  )
  return letter ?? null
}
