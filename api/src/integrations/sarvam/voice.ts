import type { Language } from '@anvaya/shared'
import { AiFailed } from '../ports'
import type { VoicePort } from '../ports'
import type { CallSarvam } from './client'
import { mp3In } from './sound'

/** One calm voice for each language Bulbul speaks. */
const VOICES: Partial<Record<Language, string>> = {
  'bn-IN': 'roopa_bn_conversational',
  'en-IN': 'simran_en_narration',
  'gu-IN': 'pooja_gu_conversational',
  'hi-IN': 'roopa_hi_narration',
  'kn-IN': 'chaitra_kn_narration',
  'ml-IN': 'anagha_ml_companion',
  'mr-IN': 'ritu_mr_narration',
  'od-IN': 'barsha_or_stories',
  'pa-IN': 'harpreet_pa_narration',
  'ta-IN': 'meenakshi_ta_narration',
  'te-IN': 'lavanya_te_narration',
}

/** Bulbul v4 Flash, a little slower than usual so it's easy to follow. */
export function createVoice(call: CallSarvam): VoicePort {
  return {
    async readAloud({ text, language }) {
      const speaker = VOICES[language]
      if (speaker === undefined) throw new AiFailed('NoVoiceForThisLanguage', { charged: false, next: 'give_up' })
      const { audios } = (await call('/text-to-speech', {
        text,
        language_code: language,
        model: 'bulbul:v4-flash',
        speaker,
        pace: 0.9,
        output_audio_codec: 'mp3',
      })) as { audios?: string[] }
      return mp3In(audios?.[0])
    },
  }
}
