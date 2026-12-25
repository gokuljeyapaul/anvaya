import type { Language, PersonId, Transcript, TurnId } from '@anvaya/shared'
import type { Trash } from '../core/trash'
import type { DatabasePort, FilesPort, Suggestions } from '../integrations/ports'
import type { Seconds } from './length'
import { linesOf, textOf } from './lines'
import type { PaidAi } from './paid-ai'
import type { JobKind } from './queue'
import { readResults, saveResult } from './results'
import type { Suggested } from './results'
import { canBeAShow, scenesOf } from './scenes'

/** As many as the model is asked for. Each one is paid to be spelled. */
const MOST_WORDS = 5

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
  authorId: PersonId
  /** Who made the private link it was answered through, if its author has no account. That person's links pay. */
  linkMaker: PersonId | null
  text: string | null
  audioPath: string | null
  /** The language it was said in, and the language of the person it was said to. */
  from: Language
  to: Language
  /** How long the recording lasts, if anybody could count that, and how big it is. */
  seconds: Seconds
  bytes: number | null
}

/** `beforeStart` notes an outside job before it can call back. */
type Step = (needs: StepNeeds, turn: TurnForAi, beforeStart: (jobId: string) => Promise<void>) => Promise<StepOutcome>

/** A new place each time, because an older sound of the same turn may still be waiting to be deleted. */
const newPlaceOf = ({ id, authorId }: TurnForAi) => `${authorId}/read-aloud/${id}/${crypto.randomUUID()}`
/** A sound that is just being made, as SQL over `job`. Nothing else points to it yet. */
export const IS_A_NEW_SOUND = (path: string) =>
  `job.kind = 'read_aloud' and job.status = 'running' and ${path} like '%/read-aloud/' || job.turn_id || '/%'`

export const STEPS: Record<JobKind, Step> = {
  async transcribe({ db, files, ai }, turn, beforeStart) {
    const { audioPath, bytes, seconds, from: language } = turn
    if (audioPath === null || bytes === null) throw new Error('There is no recording to transcribe')
    const names = await namesAround(db, turn.id)
    const open = () => files.read(audioPath)
    const { jobId } = await ai.startTranscription({ open, bytes, seconds, language, names, beforeStart })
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
    let { suggestions } = await readResults(db, turn.id)
    if (!suggestions) {
      const { words, nextQuestion } = await ai.suggest({ transcript, language: turn.to })
      suggestions = { wordsWorthKeeping: worthKeeping(transcript, words), nextQuestion }
      await saveResult(db, turn.id, 'suggestions', suggestions)
    }
    for (const kept of suggestions.wordsWorthKeeping) {
      if (kept.spelling !== null) continue
      const text = transcript.words[kept.word]?.text ?? ''
      kept.spelling = await ai.transliterate({ text, from: turn.from, to: turn.to })
      await saveResult(db, turn.id, 'suggestions', suggestions)
    }
    return 'done'
  },

  async direct({ db, ai }, turn) {
    const transcript = await transcriptOf(db, turn.id)
    let { judgement } = await readResults(db, turn.id)
    if (!judgement) {
      judgement = await ai.judge(transcript)
      await saveResult(db, turn.id, 'judgement', judgement)
    }
    const scenes = canBeAShow(judgement) ? scenesOf(transcript.words, await ai.direct(transcript)) : []
    await saveResult(db, turn.id, 'scenes', scenes)
    return 'done'
  },

  async read_aloud({ db, files, ai, trash }, turn) {
    const said = turn.text ?? textOf((await transcriptOf(db, turn.id)).words)
    const lines = turn.from === turn.to ? [said] : await ai.translate({ lines: [said], from: turn.from, to: turn.to })
    const text = lines.join(' ')
    const { audio, contentType } = await ai.readAloud({ text, language: turn.to })
    const path = newPlaceOf(turn)
    await files.write({ path, content: audio, contentType })
    if (!(await saveResult(db, turn.id, 'read_aloud', { text, path }))) await trash.add(db, [path])
    return 'done'
  },
}

/** Only words that were really said, and each word once. */
function worthKeeping({ words }: Transcript, suggested: Suggestions['words']): Suggested['wordsWorthKeeping'] {
  const once = new Map<string, Suggested['wordsWorthKeeping'][number]>()
  for (const { word, meaning } of suggested) {
    const said = words[word]
    if (said && !once.has(said.text)) once.set(said.text, { word, meaning, spelling: null })
  }
  return [...once.values()].slice(0, MOST_WORDS)
}

/** Something written only has to be read aloud. */
export const firstStepOf = (audioPath: string | null): JobKind => (audioPath === null ? 'read_aloud' : 'transcribe')

/** What a finished transcript makes possible. */
export type TurnKind = 'question' | 'story' | 'reply'
export function stepsAfterTranscript(turnKind: TurnKind): JobKind[] {
  if (turnKind === 'question') return ['read_aloud']
  // A quick reply isn't a story to act out.
  return turnKind === 'story' ? ['translate', 'suggest', 'direct'] : ['translate', 'suggest']
}

/** Null when its author has not allowed AI, or has changed their mind. */
export async function turnForAi(db: DatabasePort, turnId: TurnId): Promise<TurnForAi | null> {
  const [turn] = await db.query<TurnForAi>(
    `select turn.id, turn.author_id as "authorId", turn.text, turn.audio_path as "audioPath",
            case when author.login_id is null then thread.asked_by end as "linkMaker",
            author.language as "from", listener.language as "to",
            media.seconds, media.bytes::float8 as bytes
       from turn left join media on media.path = turn.audio_path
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

/** Helps the speech service spell the names of the two people talking, and nothing that others call somebody. */
async function namesAround(db: DatabasePort, turnId: TurnId): Promise<string[]> {
  const rows = await db.query<{ name: string }>(
    `with talk as (
       select thread.circle_id, talker.id from turn
         join thread on thread.id = turn.thread_id
         join person talker on talker.id in (thread.asked_by, thread.teller_id)
        where turn.id = $1)
     select person.name from talk
       join circle_member member on member.circle_id = talk.circle_id and member.removed_at is null
       join person on person.id = member.person_id
     union
     select called.name from talk
       join call_name called on called.circle_id = talk.circle_id and called.caller_id = talk.id`,
    [turnId],
  )
  return rows.map((row) => row.name)
}
