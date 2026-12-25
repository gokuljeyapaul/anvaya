import type { Input, Language, LetterId, LetterTranslation, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { askForTranslation, translationOf } from '../../jobs'
import { holdAiConsent } from '../consent'

export interface TranslationNeeds {
  db: DatabasePort
  wake: () => void
}

type Translated = LetterTranslation | 'not_found' | 'invalid_request' | 'ai_not_allowed'

interface Written {
  writer: PersonId
  text: string | null
  language: Language
}

async function read(on: DatabasePort, letterId: LetterId): Promise<Written | undefined> {
  const [letter] = await on.query<Written>(
    `select from_id as writer, text, coalesce(letter.language, person.language) as language
       from letter join person on person.id = from_id where letter.id = $1`,
    [letterId],
  )
  return letter
}

/** A letter in another language, for whoever may already see it. The letter itself never changes. */
export function createTranslations({ db, wake }: TranslationNeeds) {
  return {
    async readIn(reader: PersonId, { letterId, language }: Input<'readLetterIn'>): Promise<Translated> {
      const found = await db.transaction(async (tx) => {
        const letter = await read(tx, letterId)
        if (!letter) return 'not_found'
        if (letter.text === null) return 'invalid_request'
        if (letter.language === language) return { status: 'ready', text: letter.text, isDue: false } as const
        // The letter is its writer's, so only they can allow it.
        if (!(await holdAiConsent(tx, letter.writer))) return 'ai_not_allowed'
        return (await askForTranslation(tx, { letterId, language, askedBy: reader })) ?? 'not_found'
      })
      if (typeof found === 'string') return found
      if (found.isDue) wake()
      return { language, status: found.status, text: found.text }
    },

    /** Only looks. Null when nobody has asked for it. */
    async seeIn({ letterId, language }: Input<'seeLetterIn'>): Promise<LetterTranslation | null> {
      const letter = await read(db, letterId)
      if (letter?.text == null) return null
      if (letter.language === language) return { language, status: 'ready', text: letter.text }
      const made = await translationOf(db, letterId, language)
      return made && { language, status: made.status, text: made.text }
    },
  }
}
