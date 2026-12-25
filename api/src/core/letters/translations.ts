import type { Input, Language, LetterTranslation, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { translationOf } from '../../jobs'
import { holdAiConsent } from '../consent'

export interface TranslationNeeds {
  db: DatabasePort
  wake: () => void
}

type Translated = LetterTranslation | 'not_found' | 'invalid_request' | 'ai_not_allowed'

/** A letter in another language, for whoever may already see it. The letter itself never changes. */
export function createTranslations({ db, wake }: TranslationNeeds) {
  return {
    async readIn({ letterId, language }: Input<'readLetterIn'>): Promise<Translated> {
      const found = await db.transaction(async (tx) => {
        const [letter] = await tx.query<{ writer: PersonId; text: string | null; language: Language }>(
          `select from_id as writer, text, coalesce(letter.language, person.language) as language
             from letter join person on person.id = from_id where letter.id = $1`,
          [letterId],
        )
        if (!letter) return 'not_found'
        if (letter.text === null) return 'invalid_request'
        if (letter.language === language) return { status: 'ready', text: letter.text, isDue: false } as const
        // The letter is its writer's, so only they can allow it.
        if (!(await holdAiConsent(tx, letter.writer))) return 'ai_not_allowed'
        return (await translationOf(tx, letterId, language)) ?? 'not_found'
      })
      if (typeof found === 'string') return found
      if (found.isDue) wake()
      return { language, status: found.status, text: found.text }
    },
  }
}
