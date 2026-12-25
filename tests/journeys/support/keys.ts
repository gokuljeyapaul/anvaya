import type { Input, Output } from '@anvaya/shared'
import { newPhone } from '../../support/software-passkey'

type Asked = Output<'startProof'>['options']
type Made = Input<'finishPasskey'>['passkey']
type Used = Input<'finishPasskeySignIn'>['passkey']
/** The page that a phone believes it is on. */
interface Page {
  origin: string
}

/** The passkeys on one phone. */
export interface Keys {
  create: (asked: Asked, page: Page) => Promise<Made>
  get: (asked: Asked, page: Page) => Promise<Used>
}

export function newKeys(): Keys {
  const phone = newPhone()
  // A phone answers with whatever it likes, and what comes out is checked against the contract as it is sent.
  return {
    create: async (asked, { origin }) => (await phone.create(asked as never, { origin })) as unknown as Made,
    get: async (asked, { origin }) => (await phone.get(asked, { origin })) as unknown as Used,
  }
}
