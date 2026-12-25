import { STORIES } from '.'
import * as gentle from './judged-gentle'
import * as sad from './judged-sad'
import type { Story } from './types'

/** Enough of a story to say what it is and how it feels. */
export type Judged = Pick<Story, 'id' | 'tests' | 'language' | 'lines' | 'english' | 'moods'> & {
  kind: Story['kind'] | 'other'
}

const ALL: Judged[] = [...STORIES, ...Object.values(gentle), ...Object.values(sad)]

/**
 * For choosing the threshold and the wording. Look at these as often as you like.
 * Picked by hand before anything was asked, so that each language and each hard case is here once.
 */
const FOR_PRACTICE = new Set([
  'swallowed-tooth',
  'first-scooter',
  'rasam',
  'the-empty-chair',
  'cards-in-the-flood',
  'salt-in-the-kheer',
  'nana-and-the-radio',
  'the-mouse-and-the-lion',
  'kites-with-my-brother',
  'the-wrong-wedding',
])

export const PRACTICE = ALL.filter(({ id }) => FOR_PRACTICE.has(id))
/** Asked once, after the threshold and wording are settled. Never choose either by looking at these. */
export const HELD_BACK = ALL.filter(({ id }) => !FOR_PRACTICE.has(id))
