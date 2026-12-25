import type { AiPorts, Prices } from '../ports'
import { answerIn, asMessages, createStoryReader } from '../chat'
import { createClient } from './client'
import type { SarvamNeeds } from './client'
import { createJudge } from './judge'
import { createSpeech } from './speech'
import type { CallbackSettings } from './speech'
import { createSpelling } from './spelling'
import { createVoice } from './voice'

/** From docs.sarvam.ai on 25 December 2026. The story prices are upper estimates of what the model writes. */
export const sarvamPrices: Prices = {
  transcribePerMinute: 49,
  translatePerLine: 5,
  transliteratePerThousandCharacters: 200,
  readAloudPerThousandCharacters: 200,
  readStory: 40,
  // INR 4 for a million tokens. This is enough for 5000, and a long story with our questions is less.
  judgeStory: 2,
}

const MOST_WRITING = 16_000

export function createSarvam(needs: SarvamNeeds & CallbackSettings): Omit<AiPorts, 'prices'> {
  const call = createClient(needs)
  return {
    speech: createSpeech(call, needs),
    voice: createVoice(call),
    spelling: createSpelling(call),
    judge: createJudge(call),
    // With "medium" it thinks first. Without that, it mistook a tooth for a toothpick.
    story: createStoryReader(async (input) =>
      answerIn(
        await call('/v2/chat/completions', {
          model: 'sarvam-105b',
          reasoning_effort: 'medium',
          max_tokens: MOST_WRITING,
          ...asMessages(input),
        }),
      ),
    ),
  }
}
