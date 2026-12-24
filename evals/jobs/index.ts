import type { Job } from '../support/check'
import { captions } from './captions'
import { directing } from './directing'
import { oldMistakes } from './old-mistakes'
import { readingAloud } from './reading-aloud'
import { spelling } from './spelling'
import { suggestions } from './suggestions'
import { transcription } from './transcription'

export const JOBS: Job[] = [transcription, captions, suggestions, directing, readingAloud, spelling]
export { oldMistakes }
