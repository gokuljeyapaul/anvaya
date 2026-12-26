import type { ChildId, CircleId, ThreadId, Turn } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { PutFile } from '../recording/outbox'
import type { AfterAsking } from './after-asking'
import type { Askable, Place } from './askable'
import type { AskStart } from './ask-start'
import type { AskTrouble } from './ask-trouble'
import type { ForOne } from './for-child'
import type { Flow } from './held'
import type { Newcomer, NewcomerTrouble } from './newcomer'
import type { PageTrouble } from './page'
import type { PlayerState, Sound } from './player'
import type { Listen, RecorderState } from './recorder'
import type { Stopped } from './waiting'

export type AskState =
  | { show: 'loading' }
  | { show: PageTrouble }
  /** No circle yet, or nobody else in one that others run. */
  | { show: 'nobody' }
  | ({
      show: 'question'
      /** Empty when there is nobody yet, but somebody can be added. */
      people: Askable[]
      who: Askable | null
      /** The circles where they may add somebody without an account. */
      addTo: Place[]
      adding: { is: 'no' | 'sending' } | { is: 'refused'; trouble: NewcomerTrouble }
      /** Somebody else gets this same question, words and voice. Then there is nothing to say, only whom to choose. */
      instead: Turn | null
      /** Typed instead of spoken. What was spoken goes first. */
      words: string
      recorder: RecorderState
      secondsAllowed: number
      sending: boolean
      trouble: AskTrouble | null
      sound: PlayerState
    } & ForOne)
  | ({
      show: 'sent'
      who: Askable
      threadId: ThreadId
      /** The address to pass on. It is shown only now. */
      linkUrl: string
      /** `link`: whoever holds it can answer. `joined`: they sign in. `must_join`: they need an account first, so `invite`. */
      reach: 'link' | 'joined' | 'must_join'
      invitation: { is: 'none' | 'making' | 'failed' } | { is: 'ready'; linkUrl: string | null }
    } & Omit<Extract<AfterAsking, { is: 'sent' }>, 'is'>)
  /** The question isn't there any more, and its link leads nowhere. */
  | { show: 'stopped'; who: Askable; how: Stopped }

export interface AskFlow extends Flow<AskState> {
  open: () => Promise<void>
  close: () => void
  choose: (who: Askable | null) => void
  /** Somebody without an account. Afterwards they are chosen. */
  add: (circleId: CircleId, who: Newcomer) => Promise<void>
  /** One of `children`, or nobody. */
  chooseChild: (childId: ChildId | null) => void
  /** At `child_not_allowed`: their own yes to that circle, and then it goes. */
  allowChild: () => Promise<void>
  write: (words: string) => void
  record: () => Promise<void>
  stop: () => Promise<void>
  playBack: () => void
  quiet: () => void
  /** Throws the recording away. */
  recordAgain: () => void
  send: () => Promise<void>
  agree: () => Promise<void>
  /** For somebody who has to join before they can answer. */
  invite: () => Promise<void>
  /** Afterwards, while it has an `opensAt`: before anybody else learns of it. */
  stopQuestion: () => Promise<void>
}

export interface AskNeeds {
  call: Call
  put: PutFile
  listen: Listen
  sound: () => Sound
  /** What to begin with, such as the next question for the same person. */
  start?: AskStart
}
