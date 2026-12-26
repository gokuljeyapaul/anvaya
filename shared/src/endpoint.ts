import type { z } from 'zod'

/** What can() may be asked about each kind of thing. A pair that isn't here does not compile. */
export interface ActionsOn {
  circle:
    | 'see_circle'
    | 'invite'
    | 'add_member'
    | 'remove_member'
    | 'change_member'
    | 'set_role'
    | 'set_member_city'
    | 'correct_member'
    | 'rename_circle'
    | 'close_circle'
    | 'ask'
    | 'send_letter'
    | 'add_child'
    | 'ask_for_reading'
    | 'take_out'
  thread: 'cancel_link' | 'hear' | 'reply' | 'rename_thread' | 'add_side' | 'leave_gathering' | 'hand_over'
  turn: 'hear' | 'confirm_speaker' | 'keep_word' | 'direct_show' | 'delete'
  word: 'let_word_go'
  media: 'see_media' | 'change_media'
  post: 'see_post' | 'change_post'
  letter: 'see_letter' | 'take_back_letter'
  letter_draft: 'see_letter_draft'
  memory: 'see_memory' | 'change_memory'
  reading: 'see_reading' | 'delete_reading'
  child: 'look_after'
}
export type ThingKind = keyof ActionsOn
export type Action = ActionsOn[ThingKind]

/** Checked by can() before any handler runs. */
type OfMember = {
  [T in ThingKind]: {
    who: 'member'
    action: ActionsOn[T]
    thing: T
    param: string
    fields?: Record<string, ActionsOn[T]>
  }
}[ThingKind]

/** Who may call an endpoint. `member` is checked by can() before any handler runs. */
export type Access =
  | { who: 'anyone' }
  /** A used link is refused unless `evenIfUsed`, which lets a phone ask again whether its story arrived. */
  | { who: 'link_holder'; evenIfUsed?: true }
  /** Has the secret of an invitation, which `api/src/core/circles` then looks at. They may have no account yet. */
  | { who: 'invitation_holder' }
  /** Both that, and signed in. */
  | { who: 'invited_member' }
  | { who: 'signed_in' }
  /** A phone in a child's hand. It can call nothing else, not even what anyone can. */
  | { who: 'child_view' }
  /** One of the two who run Anvaya, for 15 minutes. can() has never heard of them. */
  | { who: 'admin' }
  /** The same two, signed in and about to prove it. */
  | { who: 'admin_to_be' }
  /**
   * `param` names the thing, in the address or else in the body. When some fields have a rule of their own, can() is
   * asked that too for each one that is sent.
   */
  | OfMember

/** The secret of a private link, and of an invitation. In a header, they stay out of addresses and logs. */
export const LINK_HEADER = 'x-anvaya-link'
export const INVITATION_HEADER = 'x-anvaya-invitation'

/** Every address of the contract is below this. In `v1` we only add. */
export const API_VERSION = '/v1'

/** The groups in docs/openapi.json. */
export type Tag =
  | 'Accounts'
  | 'Admins'
  | 'Children'
  | 'Circles'
  | 'Invitations'
  | 'Letters'
  | 'Media'
  | 'Memories'
  | 'Passkeys'
  | 'Private link'
  | 'Safety'
  | 'Stories'
  | 'Timelines'
  | 'Voice helper'
  | 'Voices'
  | 'Words and shows'

export interface Endpoint {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Without the version. */
  path: string
  /** What it is for, in one line. */
  summary: string
  tag: Tag
  /**
   * What it answers when it works. 204 is for `Done`, which then has no body. `[201, 200]` is 200 when the same was
   * there already, and `[202, 200]` is 202 for as long as it is being made.
   */
  statuses: readonly [200] | readonly [201] | readonly [204] | readonly [201, 200] | readonly [202, 200]
  /** Where to find what this made, and which field of the answer has its id. One without an id has no `from`. */
  made?: { at: string; from?: string }
  access: Access
  /** Path parameters, together with the JSON body of a POST, PUT or PATCH, or with what follows "?" for a GET. */
  input: z.ZodObject
  output: z.ZodType
}

/** Checks the shape while keeping the exact types. */
export function endpoints<const T extends Record<string, Endpoint>>(all: T): T {
  return all
}
