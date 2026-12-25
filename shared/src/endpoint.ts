import type { z } from 'zod'

export type Action =
  | 'see_circle'
  | 'invite'
  | 'remove_member'
  | 'set_role'
  | 'set_member_city'
  | 'close_circle'
  | 'ask'
  | 'cancel_link'
  | 'hear'
  | 'reply'
  | 'confirm_speaker'
  | 'keep_word'
  | 'direct_show'
  | 'delete'
  | 'see_media'
  | 'change_media'
  | 'see_post'
  | 'change_post'
  | 'send_letter'
  | 'see_letter'
  | 'take_back_letter'
  | 'see_letter_draft'
  | 'see_memory'
  | 'change_memory'
  | 'add_child'
  | 'look_after'
  | 'ask_for_reading'
  | 'see_reading'
  | 'delete_reading'

export type ThingKind =
  'circle' | 'thread' | 'turn' | 'media' | 'post' | 'letter' | 'letter_draft' | 'memory' | 'reading' | 'child'

/** Who may call an endpoint. `member` is checked by can() before any handler runs. */
export type Access =
  | { who: 'anyone' }
  /** A used link is refused unless `evenIfUsed`, which lets a phone ask again whether its story arrived. */
  | { who: 'link_holder'; evenIfUsed?: true }
  | { who: 'signed_in' }
  /** A phone in a child's hand. It can call nothing else, not even what anyone can. */
  | { who: 'child_view' }
  | { who: 'member'; action: Action; thing: ThingKind; param: string }

export interface Endpoint {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE'
  path: string
  access: Access
  /** Path parameters together with the JSON body, or with what follows "?" for a GET. */
  input: z.ZodObject
  output: z.ZodType
}

/** Checks the shape while keeping the exact types. */
export function endpoints<const T extends Record<string, Endpoint>>(all: T): T {
  return all
}
