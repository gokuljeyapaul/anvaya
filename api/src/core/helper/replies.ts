import type { HelperReply, Language, PersonId } from '@anvaya/shared'
import { DailyLimitReached, NoLongerAllowed } from '../../jobs'
import type { HelperAi } from '../../jobs'
import { kindOf, PlainError } from '../plain-error'
import { sentencesFor } from './sentences'

export interface RepliesNeeds {
  /** Null when there is no helper. */
  aiFor: ((person: PersonId) => HelperAi) | null
  report: (error: unknown) => void
}

type Say = ReturnType<typeof sentencesFor>['say']
type More = Partial<Omit<HelperReply, 'says' | 'speech'>>

/** What the helper says, and asking the AI behind it. */
export function createReplies({ aiFor, report }: RepliesNeeds) {
  /** Null when it failed, the day's money is used up, or they have just said no. The original error may quote them, so only its kind is told. */
  async function attempt<T>(step: 'hear' | 'understand' | 'read_aloud', work: () => Promise<T>): Promise<T | null> {
    try {
      return await work()
    } catch (error) {
      const isExpected = error instanceof DailyLimitReached || error instanceof NoLongerAllowed
      if (!isExpected) report(new PlainError(`Helper step ${step} failed: ${kindOf(error)}`))
      return null
    }
  }

  async function reply(
    { personId, language }: { personId: PersonId; language: Language },
    words: (say: Say) => string,
    { isAloud = true, ...more }: More & { isAloud?: boolean } = {},
  ): Promise<HelperReply> {
    const spoken = sentencesFor(language)
    const says = words(spoken.say)
    const ai = isAloud ? aiFor?.(personId) : null
    const read = ai ? await attempt('read_aloud', () => ai.readAloud({ text: says, language: spoken.language })) : null
    const speech = read && base64(new Uint8Array(read.audio))
    return { wants: 'words', choices: [], pending: null, news: [], open: null, ...more, says, speech }
  }

  return { attempt, reply }
}

export type Replies = ReturnType<typeof createReplies>

/** A few at a time, because a function takes only so many arguments. */
function base64(bytes: Uint8Array): string {
  const AT_ONCE = 8192
  let text = ''
  for (let i = 0; i < bytes.length; i += AT_ONCE) text += String.fromCharCode(...bytes.subarray(i, i + AT_ONCE))
  return btoa(text)
}
