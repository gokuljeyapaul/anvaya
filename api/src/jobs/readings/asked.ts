import type { Language, PersonId, TurnId } from '@anvaya/shared'
import { voiceConsent } from '../../core/consent'
import type { DatabasePort, VoiceConsent } from '../../integrations/ports'
import { textOf } from '../lines'
import { readResults } from '../results'
import { turnForAi } from '../steps'
import type { ReadingJob } from './queue'

/** What stands on our shelf. */
export interface Tales {
  find: (taleId: string, language: string) => { text: string } | null
}

export interface ToSay {
  text: string
  language: Language
  /** Null for the standard voice. */
  copied: { samplePath: string; consent: VoiceConsent } | null
  /** What the pieces so far are. Null before the first. */
  contentType: string | null
}

interface Row {
  language: Language
  taleId: string | null
  turnId: TurnId | null
  voiceOf: PersonId | null
  samplePath: string | null
  contentType: string | null
}

/** Asked again before every piece. Null when somebody deleted it, took back a yes, or took over the work. */
export async function whatToSay(
  db: DatabasePort,
  tales: Tales,
  { readingId, takes }: ReadingJob,
): Promise<ToSay | null> {
  const [reading] = await db.query<Row>(
    `select reading.language, reading.tale_id as "taleId", reading.turn_id as "turnId", reading.voice_of as "voiceOf",
            media.path as "samplePath", reading_job.content_type as "contentType"
       from reading_job join reading on reading.id = reading_job.reading_id
       left join voice on voice.person_id = reading.voice_of
       left join media on media.id = voice.media_id
      where reading_job.reading_id = $1 and reading_job.takes = $2 and reading_job.status = 'running'`,
    [readingId, takes],
  )
  if (!reading) return null
  const text = await textToSay(db, tales, reading)
  if (text === null) return null
  const { language, contentType, voiceOf, samplePath } = reading
  if (voiceOf === null) return { text, language, contentType, copied: null }
  const consent = await voiceConsent(db, voiceOf)
  return consent && samplePath !== null ? { text, language, contentType, copied: { samplePath, consent } } : null
}

async function textToSay(db: DatabasePort, tales: Tales, reading: Row): Promise<string | null> {
  const { taleId, turnId, language, voiceOf } = reading
  if (taleId !== null) return tales.find(taleId, language)?.text ?? null
  const turn = turnId === null ? null : await turnForAi(db, turnId)
  // Whatever the database says, a copied voice never says another person's words.
  if (!turn || (voiceOf !== null && voiceOf !== turn.authorId)) return null
  return wordsOfStory(db, turn.id)
}

/** What somebody said or wrote as their story. Null for a question or a reply, and while it isn't written down yet. */
export async function wordsOfStory(db: DatabasePort, turnId: TurnId): Promise<string | null> {
  const [story] = await db.query<{ text: string | null }>(`select text from turn where id = $1 and kind = 'story'`, [
    turnId,
  ])
  if (!story) return null
  const words = story.text ?? textOf((await readResults(db, turnId)).transcript?.words ?? [])
  return words.trim() === '' ? null : words
}
