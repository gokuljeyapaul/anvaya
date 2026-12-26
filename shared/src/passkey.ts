import { z } from 'zod'
import { PasskeyId } from './ids'
import { Name, Person, Timestamp } from './models'

const LONGEST = 20_000
const Bytes = z
  .string()
  .min(1)
  .max(LONGEST)
  .regex(/^[\w-]+$/)

/** What a phone is asked to sign, exactly as browsers and phone apps read it. It is for them, and not for our screens. */
export const PasskeyOptions = z.looseObject({ challenge: z.string() })

const answer = <Shape extends z.ZodRawShape>(response: Shape) =>
  z.object({
    id: Bytes,
    rawId: Bytes,
    type: z.literal('public-key'),
    response: z.object({ clientDataJSON: Bytes, ...response }),
  })

/** The answer of a phone that has just made a passkey, as its own `toJSON()` writes it. We need no more of it. */
export const NewPasskey = answer({ attestationObject: Bytes })
export type NewPasskey = z.infer<typeof NewPasskey>

/** The answer of a phone that has used one. */
export const UsedPasskey = answer({ authenticatorData: Bytes, signature: Bytes })
export type UsedPasskey = z.infer<typeof UsedPasskey>

/** As its owner sees it in a list. The number is ours, and not the one the phone knows it by. */
export const Passkey = z.object({ id: PasskeyId, name: Name, addedAt: Timestamp })
export type Passkey = z.infer<typeof Passkey>

/** Someone who has just come in with a new passkey. This is the only time the code is shown. */
export const Entered = z.object({ person: Person, recoveryCode: z.string() })
export type Entered = z.infer<typeof Entered>

/** What needs a fresh proof of who somebody is. `add_password` is for a new one in place of the last, too. */
export const Change = z.enum([
  'add_passkey',
  'remove_passkey',
  'add_password',
  'new_recovery_code',
  'close_account',
  'close_circle',
  'be_admin',
])
export type Change = z.infer<typeof Change>
