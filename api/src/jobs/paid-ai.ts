import { Transcript } from '@anvaya/shared'
import type { AiPorts, LanguagePort, SpeechPort, StoryPort, VoicePort } from '../integrations/ports'
import type { Spending } from './spending'

/** The length isn't known until a recording has been transcribed, so this much is set aside first. */
const RESERVED_MINUTES = 10
const MINUTE_MS = 60_000

export interface PaidAi extends Pick<LanguagePort, 'translate' | 'transliterate'> {
  startTranscription: SpeechPort['startTranscription']
  fetchTranscript: SpeechPort['fetchTranscript']
  readAloud: VoicePort['readAloud']
  suggest: StoryPort['suggest']
  direct: StoryPort['direct']
}

/** The only AI the job steps are given. Every call pays first, so no step can forget the daily limit. */
export function createPaidAi({ speech, voice, language, story, prices }: AiPorts, spending: Spending): PaidAi {
  const forText = (text: string, perThousand: number) => spending.reserve(Math.ceil((text.length * perThousand) / 1000))

  return {
    async startTranscription(input) {
      await spending.reserve(RESERVED_MINUTES * prices.transcribePerMinute)
      return speech.startTranscription(input)
    },
    /** Free: the transcription itself was paid for. Gives back the minutes that weren't used. */
    async fetchTranscript(jobId) {
      const transcript = Transcript.parse(await speech.fetchTranscript(jobId))
      const minutes = Math.ceil((transcript.words.at(-1)?.endMs ?? 0) / MINUTE_MS)
      await spending.giveBack(Math.max(0, RESERVED_MINUTES - minutes) * prices.transcribePerMinute)
      return transcript
    },
    async translate(input) {
      await forText(input.text, prices.translatePerThousandCharacters)
      return language.translate(input)
    },
    async transliterate(input) {
      await forText(input.text, prices.transliteratePerThousandCharacters)
      return language.transliterate(input)
    },
    async readAloud(input) {
      await forText(input.text, prices.readAloudPerThousandCharacters)
      return voice.readAloud(input)
    },
    async suggest(input) {
      await spending.reserve(prices.readStory)
      return story.suggest(input)
    },
    async direct(transcript) {
      await spending.reserve(prices.readStory)
      return story.direct(transcript)
    },
  }
}
