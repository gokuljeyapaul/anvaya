import { Transcript } from '@anvaya/shared'
import { AiFailed } from '../integrations/ports'
import type {
  AiPorts,
  DatabasePort,
  JudgePort,
  SpeechPort,
  SpellingPort,
  StoryPort,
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
}

/** The only AI the job steps are given. Every call pays first, so no step can forget the daily limit. */
export function createPaidAi({ speech, voice, spelling, story, judge, prices }: AiPorts, spending: Spending): PaidAi {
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
  }
}

function surelyFree(error: unknown): boolean {
  return error instanceof AiFailed && !error.failure.charged
}
