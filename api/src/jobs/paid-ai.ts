import { Transcript } from '@anvaya/shared'
import { AiFailed } from '../integrations/ports'
import type {
  AiPorts,
  CloneVoicePort,
  DatabasePort,
  DictationPort,
  HelperPort,
  JudgePort,
  PagesPort,
  SpeechPort,
  SpellingPort,
  StoryPort,
  TranslationPort,
  VoicePort,
} from '../integrations/ports'
import type { Spending } from './spending'

/** The length isn't known until a recording has been transcribed, so this much is set aside first. */
const RESERVED_MINUTES = 10
const MINUTE_MS = 60_000

export interface PaidAi extends StoryPort {
  startTranscription: SpeechPort['startTranscription']
  /** Free: the transcription itself was paid for. */
  fetchTranscript: SpeechPort['fetchTranscript']
  /** Counts the minutes really used, in the transaction that keeps the transcript, so they count only once. */
  countMinutes: (tx: DatabasePort, transcript: Transcript) => Promise<void>
  readAloud: VoicePort['readAloud']
  transliterate: SpellingPort['transliterate']
  judge: JudgePort['story']
  startTidying: DictationPort['startTidying']
  /** Free, like everything that only looks or deletes. */
  fetchLetter: DictationPort['fetchLetter']
  forgetLetter: DictationPort['forgetLetter']
  /** Counts the seconds really used, in the transaction that keeps the letter. None for a job that was free. */
  countSeconds: (tx: DatabasePort, seconds: number) => Promise<void>
  startReading: PagesPort['startReading']
  fetchReading: PagesPort['fetchReading']
  translateLetter: TranslationPort['translate']
  readAloudAs: CloneVoicePort['readAloud']
  /** Null when there is no voice helper. */
  helper: HelperPort | null
}

/** The only AI the job steps are given. Every call pays first, so no step can forget the daily limit. */
export function createPaidAi(ai: AiPorts, spending: Spending): PaidAi {
  const { speech, voice, spelling, story, judge, dictation, pages, translation, cloneVoice, helper, prices } = ai

  /** Sets the money aside, and gives it back if the call surely cost nothing. */
  async function pay<T>(paise: number, work: () => Promise<T>, wasFree = surelyFree): Promise<T> {
    await spending.reserve(paise)
    try {
      return await work()
    } catch (error) {
      if (wasFree(error)) await spending.correct(-paise)
      throw error
    }
  }
  const forText = (text: string, perThousand: number) => Math.ceil((text.length * perThousand) / 1000)

  return {
    startTranscription(input) {
      let started = false
      const beforeStart = async (jobId: string) => {
        await input.beforeStart?.(jobId)
        started = true
      }
      return pay(
        RESERVED_MINUTES * prices.transcribePerMinute,
        () => speech.startTranscription({ ...input, beforeStart }),
        (error) => !started || surelyFree(error),
      )
    },
    fetchTranscript: async (jobId) => Transcript.parse(await speech.fetchTranscript(jobId)),
    countMinutes(tx, { words }) {
      const minutes = Math.ceil((words.at(-1)?.endMs ?? 0) / MINUTE_MS)
      return spending.correct((minutes - RESERVED_MINUTES) * prices.transcribePerMinute, tx)
    },
    translate: (input) => pay(input.lines.length * prices.translatePerLine, () => story.translate(input)),
    transliterate: (input) =>
      pay(forText(input.text, prices.transliteratePerThousandCharacters), () => spelling.transliterate(input)),
    readAloud: (input) => pay(forText(input.text, prices.readAloudPerThousandCharacters), () => voice.readAloud(input)),
    suggest: (input) => pay(prices.readStory, () => story.suggest(input)),
    judge: (transcript) => pay(prices.judgeStory, () => judge.story(transcript)),
    direct: (transcript) => pay(prices.readStory, () => story.direct(transcript)),
    startTidying: (input) => pay(RESERVED_MINUTES * prices.dictatePerMinute, () => dictation.startTidying(input)),
    fetchLetter: (jobId) => dictation.fetchLetter(jobId),
    forgetLetter: (jobId) => dictation.forgetLetter(jobId),
    countSeconds: (tx, seconds) =>
      spending.correct(Math.ceil((seconds / 60 - RESERVED_MINUTES) * prices.dictatePerMinute), tx),
    startReading: (input) => pay(input.pages.length * prices.readPage, () => pages.startReading(input)),
    fetchReading: (jobId) => pages.fetchReading(jobId),
    translateLetter: (input) =>
      pay(forText(input.text, prices.translatePerThousandCharacters), () => translation.translate(input)),
    readAloudAs: (input) =>
      pay(forText(input.text, prices.cloneVoicePerThousandCharacters), () => cloneVoice.readAloud(input)),
    helper: helper && {
      hear: (input) => pay(prices.hearClip, () => helper.hear(input)),
      understand: (input) => pay(prices.understand, () => helper.understand(input)),
    },
  }
}

function surelyFree(error: unknown): boolean {
  return error instanceof AiFailed && !error.failure.charged
}
