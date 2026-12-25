import { z } from 'zod'
import type { Action, ThingKind } from '../endpoint'

export const anyone = { who: 'anyone' } as const
export const linkHolder = { who: 'link_holder' } as const
export const signedIn = { who: 'signed_in' } as const
export const member = <A extends Action, T extends ThingKind>(action: A, thing: T) =>
  ({ who: 'member', action, thing, param: `${thing}Id` }) as const

export const none = z.object({})
export const Done = z.object({ done: z.literal(true) })
export const Token = z.string().min(32).max(256)
