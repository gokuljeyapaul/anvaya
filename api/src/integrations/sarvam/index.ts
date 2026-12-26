import type { AiPorts, Prices } from '../ports'
import { answerIn, asMessages, createStoryReader } from '../chat'
export { createAppWords } from './app-words'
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
import type { SafetyPort } from '../safety-port'
import type { FilesPort } from '../ports'
import { createSafetyLook } from './safety'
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
  judgeSide: 2,
  dictatePerMinute: 50,
  readPage: 50,
  translatePerThousandCharacters: 200,
  cloneVoicePerThousandCharacters: 200,
  hearClip: 25,
  // About 600 tokens with the names of a large family, and a short answer.
  understand: 2,
}

/** Prism costs INR 4 for a million tokens, and most of ours are the questions. How many Clef counts for a picture isn't said. */
const SAFETY_PRICES: SafetyPort['prices'] = { listenPerMinute: 50, lookAtWords: 2, lookAtPicture: 5 }

export const createSarvamSafety = (needs: SarvamNeeds, files: Pick<FilesPort, 'read'>): SafetyPort => ({
  ...createSafetyLook(createClient(needs), files),
  prices: SAFETY_PRICES,
})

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
