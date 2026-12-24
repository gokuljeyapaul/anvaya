import type { Transcript } from '@anvaya/shared'
import { RASAM, SCOOTER, TEACHER } from './everyday'
import { HARE, PONGAL, SCHOOL, TOOTH } from './gentle'
import { NEIGHBOURS, PICKLE } from './other-languages'
import { CHAIR, HIDING, LAST_MURUKKU, LETTER, TYPHOID } from './sad'
import type { Story } from './types'

export type { Fact, Story } from './types'

export const STORIES: Story[] = [
  TOOTH,
  HARE,
  RASAM,
  SCHOOL,
  PONGAL,
  SCOOTER,
  TEACHER,
  CHAIR,
  TYPHOID,
  HIDING,
  LETTER,
  LAST_MURUKKU,
  NEIGHBOURS,
  PICKLE,
]

/** The story as if it had been heard perfectly, so each job is judged only on its own work. */
export function transcriptOf({ language, lines }: Pick<Story, 'language' | 'lines'>): Transcript {
  const words = lines.join(' ').split(' ')
  return { language, words: words.map((text, i) => ({ text, startMs: i * 400, endMs: i * 400 + 350 })) }
}
