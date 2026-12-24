import type { Language, Transcript, TurnId } from '@anvaya/shared'
import type { Trash } from '../core/trash'
import type { DatabasePort, FilesPort } from '../integrations/ports'
import { linesOf, textOf } from './lines'
import type { PaidAi } from './paid-ai'
import type { JobKind } from './queue'
import { readResults, saveResult } from './results'
import { scenesOf } from './scenes'

export interface StepNeeds {
  db: DatabasePort
  files: FilesPort
  ai: PaidAi
  trash: Pick<Trash, 'add'>
}

/** `waiting` means an outside service will call back. */
export type StepOutcome = 'done' | { waitingFor: string }

export interface TurnForAi {
  id: TurnId
  authorId: string
  text: string | null
  audioPath: string | null
  /** The language it was said in, and the language of the person it was said to. */
  from: Language
  to: Language
}

type Step = (needs: StepNeeds, turn: TurnForAi) => Promise<StepOutcome>

export const STEPS: Record<JobKind, Step> = {
  async transcribe({ db, files, ai }, turn) {
    if (turn.audioPath === null) throw new Error('There is no recording to transcribe')
    const [audio, names] = await Promise.all([files.read(turn.audioPath), namesAround(db, turn.id)])
    const { jobId } = await ai.startTranscription({ audio, language: turn.from, names })
    return { waitingFor: jobId }
  },

  async translate({ db, ai }, turn) {
    const { words } = await transcriptOf(db, turn.id)
    const lines = turn.from === turn.to ? [] : linesOf(words)
    const said = lines.map((line) => line.text)
    const texts = lines.length === 0 ? [] : await ai.translate({ lines: said, from: turn.from, to: turn.to })
    const translation = lines.map((line, i) => ({ ...line, text: texts[i] ?? '' }))
    await saveResult(db, turn.id, 'translation', translation)
    return 'done'
  },

  async suggest({ db, ai }, turn) {
    const transcript = await transcriptOf(db, turn.id)
    const { words, nextQuestion } = await ai.suggest({ transcript, language: turn.to })
    const wordsWorthKeeping = []
    for (const { word, meaning } of words) {
      const said = transcript.words[word]
      // The model may only point at words that were really said.
      if (!said) continue
      const spelling = await ai.transliterate({ text: said.text, from: turn.from, to: turn.to })
      wordsWorthKeeping.push({ word, meaning, spelling })
    }
    await saveResult(db, turn.id, 'suggestions', { wordsWorthKeeping, nextQuestion })
    return 'done'
  },

  async direct({ db, ai }, turn) {
    const transcript = await transcriptOf(db, turn.id)
    await saveResult(db, turn.id, 'scenes', scenesOf(transcript.words, await ai.direct(transcript)))
    return 'done'
  },

  async read_aloud({ db, files, ai, trash }, turn) {
    const said = turn.text ?? textOf((await transcriptOf(db, turn.id)).words)
    const lines = turn.from === turn.to ? [said] : await ai.translate({ lines: [said], from: turn.from, to: turn.to })
    const text = lines.join(' ')
    const { audio, contentType } = await ai.readAloud({ text, language: turn.to })
    const path = `${turn.authorId}/read-aloud/${turn.id}`
    await files.write({ path, content: audio, contentType })
    if (!(await saveResult(db, turn.id, 'read_aloud', { text, path }))) await trash.add(db, [path])
    return 'done'
  },
}

/** What a finished transcript makes possible. */
export function stepsAfterTranscript(turnKind: 'question' | 'story' | 'reply'): JobKind[] {
  if (turnKind === 'question') return ['read_aloud']
  // A quick reply isn't a story to act out.
  return turnKind === 'story' ? ['translate', 'suggest', 'direct'] : ['translate', 'suggest']
}

/** Null when its author has not allowed AI, or has changed their mind. */
export async function turnForAi(db: DatabasePort, turnId: TurnId): Promise<TurnForAi | null> {
  const [turn] = await db.query<TurnForAi>(
    `select turn.id, turn.author_id as "authorId", turn.text, turn.audio_path as "audioPath",
            author.language as "from", listener.language as "to"
       from turn
       join thread on thread.id = turn.thread_id
       join person author on author.id = turn.author_id
       join person listener
         on listener.id = case when turn.author_id = thread.teller_id then thread.asked_by else thread.teller_id end
       join consent on consent.person_id = author.id and consent.kind = 'ai_processing' and consent.granted
      where turn.id = $1`,
    [turnId],
  )
  return turn ?? null
}

async function transcriptOf(db: DatabasePort, turnId: TurnId): Promise<Transcript> {
  const { transcript } = await readResults(db, turnId)
  if (!transcript) throw new Error('This step needs a transcript first')
  return transcript
}

/** Helps the speech service spell the family's names. */
async function namesAround(db: DatabasePort, turnId: TurnId): Promise<string[]> {
  const rows = await db.query<{ name: string }>(
    `with family as (
       select member.circle_id, member.person_id from turn
         join thread on thread.id = turn.thread_id
         join circle_member member on member.circle_id = thread.circle_id
        where turn.id = $1 and member.removed_at is null)
     select person.name from family join person on person.id = family.person_id
     union
     select called.name from family
       join call_name called on called.circle_id = family.circle_id and called.person_id = family.person_id`,
    [turnId],
  )
  return rows.map((row) => row.name)
}
