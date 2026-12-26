import { textOf } from '../../api/src/jobs/lines'
import { IN_A_COPIED_VOICE } from '../stories/letters'
import { check } from '../support/check'
import type { Job } from '../support/check'
import { connected } from '../support/connected'
import { agreed } from '../support/consent'
import { paiseToHear, paiseToSay } from '../support/cost'
import { madeVoice, START_OF_WAV } from '../support/phone'
import { likenessBySound } from './reading-aloud'

/** A story in a voice copied from the computer-made one that tells the tooth story in our tests. */
export const copiedVoice: Job = {
  id: 'copied-voice',
  by: ['sarvam'],
  cases: IN_A_COPIED_VOICE.map(({ id, language, heldBack, text }) => ({
    id,
    language,
    rows: ['copiedVoice'],
    heldBack,
    paise: paiseToSay(text) + paiseToHear(text),
    run: async ({ ai, hear, recording }) => {
      const port = connected(ai, 'cloneVoice')
      const sample = (recording ? madeVoice() : START_OF_WAV).buffer
      const { audio } = await port.readAloud({ sample, text, language, consent: await agreed() })
      const heard = textOf((await hear({ audio: new Uint8Array(audio), language })).words)
      return [check('copiedVoice', `Says "${text}"`, likenessBySound(text, heard), heard)]
    },
  })),
}
