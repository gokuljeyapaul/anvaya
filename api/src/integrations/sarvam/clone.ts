import type { Language } from '@anvaya/shared'
import { AiFailed } from '../ports'
import type { CloneVoicePort } from '../ports'
import type { CallSarvam } from './client'
import { mp3In, secondsOfWav, typeOf } from './sound'

const SPOKEN: readonly Language[] = [
  'as-IN',
  'bn-IN',
  'en-IN',
  'gu-IN',
  'hi-IN',
  'kn-IN',
  'ml-IN',
  'mr-IN',
  'od-IN',
  'pa-IN',
  'ta-IN',
  'te-IN',
]
const MOST_CHARACTERS = 1000
const LONGEST_SAMPLE_SECONDS = 15

/** The sample goes with every request. Sarvam could keep a voice for us, and we never ask it to. */
export function createCloneVoice(call: CallSarvam): CloneVoicePort {
  return {
    async readAloud({ sample, text, language }) {
      const problem = whyNot(sample, text, language)
      if (problem) throw new AiFailed(problem, { charged: false, next: 'give_up' })

      const form = new FormData()
      form.append('ref_audio', new Blob([sample], { type: 'audio/wav' }), 'sample.wav')
      form.append('text', text)
      form.append('language_code', language)
      form.append('output_audio_codec', 'mp3')
      const { audio_b64: sound } = ((await call('/voices/clone', form)) ?? {}) as { audio_b64?: unknown }
      return mp3In(sound)
    },
  }
}

function whyNot(sample: ArrayBuffer, text: string, language: Language): string | null {
  if (!SPOKEN.includes(language)) return 'NoVoiceForThisLanguage'
  if (text.trim() === '' || text.length > MOST_CHARACTERS) return 'WrongLengthToRead'
  if (typeOf(sample) !== 'audio/wav') return 'SampleIsNotWav'
  return (secondsOfWav(sample) ?? 0) > LONGEST_SAMPLE_SECONDS ? 'SampleTooLong' : null
}
