import type { AiPorts, Prices } from '../ports'
import { answerIn, asMessages, createStoryReader } from '../chat'
import { createClient } from './client'
import type { SarvamNeeds } from './client'
import { createCloneVoice } from './clone'
import { createDictation } from './dictate'
import { createHelper } from './helper'
import { createJudge } from './judge'
import { createPages } from './pages'
import { createSpeech } from './speech'
import type { CallbackSettings } from './speech'
import { createSpelling } from './spelling'
import { createTranslation } from './translate'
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
  dictatePerMinute: 50,
  readPage: 50,
  translatePerThousandCharacters: 200,
  cloneVoicePerThousandCharacters: 200,
  hearClip: 25,
  // About 600 tokens with the names of a large family, and a short answer.
  understand: 2,
}

const MOST_WRITING = 16_000

export function createSarvam(needs: SarvamNeeds & CallbackSettings): Omit<AiPorts, 'prices'> {
  const call = createClient(needs)
  return {
    speech: createSpeech(call, needs),
    voice: createVoice(call),
    spelling: createSpelling(call),
    judge: createJudge(call),
    dictation: createDictation(call),
    pages: createPages(call),
    translation: createTranslation(call),
    cloneVoice: createCloneVoice(call),
    helper: createHelper(call),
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
