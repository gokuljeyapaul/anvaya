import type { Circle, CircleId, Happened, Member, Profile } from '@anvaya/shared'
import { FILE_TYPES } from './files-up'
import type { FileToSend } from './files-up'
import type { ForOne } from './for-child'
import { newId } from './new-id'
import type { PageTrouble } from './page'
import type { PlayerState } from './player'
import type { PostTrouble } from './post-trouble'
import type { ReadingState } from './reading'
import type { RecorderState } from './recorder'
import type { Shared, When } from './sharing'

/** In one post, letter or memory. */
export const MOST_FILES = 9

/** What AI can write down or type out. */
export type Readable = 'voice' | 'page'

export interface Picked {
  key: string
  kind: 'picture' | 'video' | 'page'
  file: File
}

export type PostingState =
  | { show: 'loading' }
  | { show: PageTrouble }
  /** They aren't in a circle yet. */
  | { show: 'no_circle' }
  | ({
      show: 'writing'
      me: Profile
      circles: Circle[]
      /** None means that it can't be sent yet. */
      chosen: CircleId[]
      words: string
      recorder: RecorderState
      secondsAllowed: number
      files: Picked[]
      /** When it happened, as exactly as anybody knows. Only a post that goes now can say it. */
      happened: Happened | null
      when: When
      reading: ReadingState
      sending: boolean
      trouble: PostTrouble | null
      /** With `city_needed`. */
      cityNeeded: Member[]
      /** Letters that have gone already. The next `send` goes only to the others. */
      sentTo: CircleId[]
      sound: PlayerState
    } & ForOne)
  /** Look at `check` of each: until it is null or fine, nobody else sees it. */
  | { show: 'shared'; circles: Circle[]; things: Shared[] }

export type Writing = Extract<PostingState, { show: 'writing' }>

/** Where files go: into one post for all circles, or into a letter for each. */
export const placeOf = ({ when }: Writing, circleId?: CircleId) => (when.is === 'now' ? 'post' : (circleId ?? ''))

const voiceOf = ({ recorder }: Writing): FileToSend[] =>
  recorder.is === 'recorded'
    ? [{ kind: 'voice', file: recorder.recording.audio, contentType: recorder.recording.contentType }]
    : []
const asSent = ({ kind, file }: Picked): FileToSend => ({ kind, file, contentType: file.type })

export const filesOf = (now: Writing, withoutPages: boolean): FileToSend[] => [
  ...voiceOf(now),
  ...now.files.filter(({ kind }) => !withoutPages || kind !== 'page').map(asSent),
]

export const toRead = (now: Writing, what: Readable): FileToSend[] =>
  what === 'voice' ? voiceOf(now) : now.files.filter(({ kind }) => kind === 'page').map(asSent)

/** Null for a kind that we can't show. */
export function pick(file: File, wanted: 'picture' | 'page'): Picked | null {
  const isFilm = wanted === 'picture' && FILE_TYPES.video.some((type) => type === file.type)
  const kind = isFilm ? 'video' : wanted
  return FILE_TYPES[kind].some((type) => type === file.type) ? { key: newId(), kind, file } : null
}

/** AI's reading goes into one thing only. So with it, a letter can go to one circle. */
const isForOne = ({ when, reading }: Writing) => when.is !== 'now' && reading.is !== 'none' && reading.is !== 'may_we'
export const oneIfRead = (next: Writing): Writing =>
  isForOne(next) ? { ...next, chosen: next.chosen.slice(0, 1) } : next

export function chosenAfter(before: Writing, circleId: CircleId): CircleId[] {
  const { chosen } = before
  if (chosen.includes(circleId)) return chosen.filter((id) => id !== circleId)
  return isForOne(before) ? [circleId] : [...chosen, circleId]
}

/** Is there something to send, and somebody to send it to? */
export function isReadyToPost(now: Writing): boolean {
  const { chosen, words, recorder, files, reading } = now
  if (chosen.length === 0 || recorder.is === 'recording' || reading.is === 'sending') return false
  return words.trim() !== '' || recorder.is === 'recorded' || files.length > 0
}
