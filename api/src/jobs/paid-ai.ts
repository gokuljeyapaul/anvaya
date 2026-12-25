import { Transcript } from '@anvaya/shared'
import type { Language, PersonId } from '@anvaya/shared'
import { holdAiConsent } from '../core/consent'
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
import { minutesToPay } from './length'
import type { Seconds } from './length'
import { createSpending } from './spending'
import type { DailyLimits, Spending } from './spending'

const MINUTE_MS = 60_000

/** They have said no since this work began. Nothing went wrong, and there is nothing left to do. */
export class NoLongerAllowed extends Error {}

type Started = Promise<{ jobId: string }>
/** Opens a recording once it is paid for. `seconds` is how long we counted it to last. */
interface Sound {
  open: () => Promise<ReadableStream>
  seconds: Seconds
}

export interface PaidAi extends StoryPort {
  startTranscription: (input: Sound & Omit<Parameters<SpeechPort['startTranscription']>[0], 'audio'>) => Started
  /** Free: the transcription itself was paid for. */
  fetchTranscript: SpeechPort['fetchTranscript']
  /**
   * Counts the minutes really used when nobody knew them before, in the transaction that keeps the transcript, so they
   * count only once.
   */
  countMinutes: (tx: DatabasePort, transcript: Transcript, seconds: Seconds) => Promise<void>
  readAloud: VoicePort['readAloud']
  transliterate: SpellingPort['transliterate']
  judge: JudgePort['story']
  startTidying: (input: Sound & { language: Language }) => Started
  /** Free, like everything that only looks or deletes. */
  fetchLetter: DictationPort['fetchLetter']
  forgetLetter: DictationPort['forgetLetter']
  /** Counts the seconds really used, in the transaction that keeps the letter. None for a job that was free. */
  countSeconds: (tx: DatabasePort, used: number, seconds: Seconds) => Promise<void>
  /** Opens the pages once they are paid for. */
  startReading: (input: { pages: (() => Promise<ArrayBuffer>)[]; language: Language }) => Started
  fetchReading: PagesPort['fetchReading']
  translateLetter: TranslationPort['translate']
  readAloudAs: CloneVoicePort['readAloud']
  /** Null when there is no voice helper. */
  helper: HelperPort | null
}

export interface Payer {
  /** Whose share of the day it is taken from. */
  pays: PersonId | null
  /** Whose words they are, and so who must have allowed AI. Null when they are nobody's, like a tale. */
  allows: PersonId | null
}
export type AiFor = (payer: Payer) => PaidAi

/** The only AI the job steps are given. Every call asks for the yes and pays first, so no step can forget either. */
export function createPaidAi(db: DatabasePort, ai: AiPorts, limits: DailyLimits): AiFor {
  return ({ pays, allows }) => {
    const mayStill = async () => allows === null || (await holdAiConsent(db, allows))
    return paidAi(ai, createSpending(db, limits, pays), mayStill)
  }
}

function paidAi(ai: AiPorts, spending: Spending, mayStill: () => Promise<boolean>): PaidAi {
  const { speech, voice, spelling, story, judge, dictation, pages, translation, cloneVoice, helper, prices } = ai

  /** Sets the money aside, and gives it back if the call surely cost nothing. */
  async function pay<T>(paise: number, work: () => Promise<T>, wasFree = surelyFree): Promise<T> {
    if (!(await mayStill())) throw new NoLongerAllowed()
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
    startTranscription({ open, seconds, ...input }) {
      let started = false
      const beforeStart = async (jobId: string) => {
        await input.beforeStart?.(jobId)
        started = true
      }
      return pay(
        minutesToPay(seconds) * prices.transcribePerMinute,
        async () =>
          withSound(await toBegin(open), (audio) => speech.startTranscription({ ...input, audio, beforeStart })),
        (error) => !started || surelyFree(error),
      )
    },
    fetchTranscript: async (jobId) => Transcript.parse(await speech.fetchTranscript(jobId)),
    async countMinutes(tx, { words }, seconds) {
      if (seconds !== null) return
      const minutes = Math.ceil((words.at(-1)?.endMs ?? 0) / MINUTE_MS)
      await spending.correct((minutes - minutesToPay(seconds)) * prices.transcribePerMinute, tx)
    },
    translate: (input) => pay(input.lines.length * prices.translatePerLine, () => story.translate(input)),
    transliterate: (input) =>
      pay(forText(input.text, prices.transliteratePerThousandCharacters), () => spelling.transliterate(input)),
    readAloud: (input) => pay(forText(input.text, prices.readAloudPerThousandCharacters), () => voice.readAloud(input)),
    suggest: (input) => pay(prices.readStory, () => story.suggest(input)),
    judge: (transcript) => pay(prices.judgeStory, () => judge.story(transcript)),
    direct: (transcript) => pay(prices.readStory, () => story.direct(transcript)),
    startTidying: ({ open, seconds, language }) =>
      pay(minutesToPay(seconds) * prices.dictatePerMinute, async () =>
        withSound(await toBegin(open), (audio) => dictation.startTidying({ audio, language })),
      ),
    fetchLetter: (jobId) => dictation.fetchLetter(jobId),
    forgetLetter: (jobId) => dictation.forgetLetter(jobId),
    countSeconds: (tx, used, seconds) =>
      spending.correct(Math.ceil((used / 60 - minutesToPay(seconds)) * prices.dictatePerMinute), tx),
    startReading: ({ pages: all, language }) =>
      pay(all.length * prices.readPage, async () => {
        const opened: ArrayBuffer[] = []
        for (const open of all) opened.push(await toBegin(open))
        return pages.startReading({ pages: opened, language })
      }),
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

/** Our own storage failed, so nothing has been asked of anybody yet. */
async function toBegin<T>(open: () => Promise<T>): Promise<T> {
  return open().catch((error: unknown) => {
    throw new AiFailed(error instanceof Error ? error.name : 'unknown', { charged: false, next: 'retry' })
  })
}

/** Closes it when nobody has listened to it after all, or the connection to storage would stay open. */
async function withSound<T>(audio: ReadableStream, work: (audio: ReadableStream) => Promise<T>): Promise<T> {
  try {
    return await work(audio)
  } catch (error) {
    await audio.cancel().catch(() => undefined)
    throw error
  }
}
