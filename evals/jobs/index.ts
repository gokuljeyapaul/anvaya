import type { Job } from '../support/check'
import { captions } from './captions'
import { copiedVoice } from './copied-voice'
import { dictation } from './dictation'
import { directing } from './directing'
import { helper } from './helper'
import { judging } from './judging'
import { letters } from './letters'
import { oldMistakes } from './old-mistakes'
import { pages } from './pages'
import { readingAloud } from './reading-aloud'
import { spelling } from './spelling'
import { suggestions } from './suggestions'
import { transcription } from './transcription'

export const JOBS: Job[] = [
  transcription,
  captions,
  suggestions,
  judging,
  directing,
  readingAloud,
  spelling,
  dictation,
  pages,
  letters,
  copiedVoice,
  helper,
]
export { oldMistakes }
