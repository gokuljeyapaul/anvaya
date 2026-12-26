import { z } from 'zod'
import type { ActionsOn, ThingKind } from '../endpoint'
import { MediaId } from '../ids'
import { canBeKept, TypedPassword } from '../models'
import { UsedPasskey } from '../passkey'

export const anyone = { who: 'anyone' } as const
export const linkHolder = { who: 'link_holder' } as const
export const invitationHolder = { who: 'invitation_holder' } as const
export const signedIn = { who: 'signed_in' } as const
export const childView = { who: 'child_view' } as const
export const admin = { who: 'admin' } as const
export const member = <T extends ThingKind, A extends ActionsOn[T]>(action: A, thing: T) =>
  ({ who: 'member', action, thing, param: `${thing}Id` }) as const

export const none = z.object({})
export const Done = z.object({ done: z.literal(true) })
export const Token = z.string().min(32).max(256)

/** Shown at the very moment of a change. For a passkey, a phone is asked first what it is for. */
export const Proof = z.union([z.strictObject({ password: TypedPassword }), z.strictObject({ passkey: UsedPasskey })])
export const Proven = z.object({ proof: Proof })

const LONGEST_TEXT = 5000
const MOST_MEDIA = 10
/** How many circles something can be shared with at once. */
export const MOST_CIRCLES = 50

/** Something somebody wrote. Nothing but spaces counts as nothing. */
export const Text = z
  .string()
  .trim()
  .max(LONGEST_TEXT)
  .refine(canBeKept)
  .transform((text) => (text === '' ? null : text))
  .nullable()
/** A place in something, counted from 0. No list is longer than the database can count. */
export const Position = z.int().min(0).max(2_147_483_647)
export const MediaIds = z.array(MediaId).max(MOST_MEDIA)

/** Every list. `next` is null at the end, and always for a list that comes whole. */
export const listOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), next: z.string().nullable() })

/** Says exactly what somebody was shown before they agreed to it. */
export const Mark = z.string().min(1).max(200)

/** Something to turn on in a list. It arrives in the address, so as text. */
export const Only = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((only) => only === true || only === 'true')
  .default(false)

/** These arrive in the address, so a number arrives as text. */
export const Paging = z.object({
  /** `next` from the page before. */
  before: z.string().min(1).max(500).optional(),
  limit: z.coerce.number<number | string>().int().min(1).max(50).default(20),
})
