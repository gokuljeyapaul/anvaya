import type { ErrorCode } from '@anvaya/shared'
import type { EnteredWithCode, Passkeys } from '../core/passkeys'
import { allow, DONE, enter, orRefused } from './results'
import type { Handlers } from './types'

/** `refuseLink` counts a link that is no good, wherever somebody tries one. */
export function createPasskeyHandlers(
  { waysIn, ...passkeys }: Passkeys,
  refuseLink: (address: string) => Promise<never>,
): Pick<Handlers, PasskeyEndpoint> {
  return {
    startPasskeyAccount: async (input, { address }) => orRefused(await passkeys.startAccount(input, address)),
    finishPasskeyAccount: async (input, { address, setSession }) =>
      enterWithCode(await passkeys.finishAccount(input, address), setSession),
    startPasskeySignIn: async (_input, { address }) => orRefused(await passkeys.startSignIn(address)),
    finishPasskeySignIn: async (input, { address, setSession }) =>
      enter(await passkeys.finishSignIn(input, address), setSession),

    startPasskeyJoin: async (_input, { address, invitation }) => {
      const asked = await passkeys.startJoin(invitation)
      return asked === 'link_unusable' ? refuseLink(address) : orRefused(asked)
    },
    finishPasskeyJoin: async (input, { address, invitation, setSession }) => {
      const joined = await passkeys.finishJoin(invitation, input)
      return joined === 'link_unusable' ? refuseLink(address) : enterWithCode(joined, setSession)
    },
    startRecovery: async (input, { address }) => orRefused(await passkeys.startRecovery(input, address)),
    finishRecovery: async (input, { setSession }) => enterWithCode(await passkeys.finishRecovery(input), setSession),

    startProof: (input, { caller }) => waysIn.startProof(input, caller.personId),
    seeWaysIn: (_input, { caller }) => waysIn.see(caller.personId),
    startPasskey: async (input, { caller }) => orRefused(await waysIn.startPasskey(caller.personId, input)),
    finishPasskey: async (input, { caller }) => orRefused(await waysIn.finishPasskey(caller.personId, input)),
    removePasskey: async (input, { caller, sessionToken }) => {
      allow(await waysIn.removePasskey(caller.personId, input, sessionToken), 'removed')
      return DONE
    },
    addPassword: async (input, { caller }) => {
      allow(await waysIn.addPassword(caller.personId, input), 'added')
      return DONE
    },
    newRecoveryCode: async (input, { caller }) => orRefused(await waysIn.newRecoveryCode(caller.personId, input)),
  }
}

type PasskeyEndpoint =
  | 'startPasskeyAccount'
  | 'finishPasskeyAccount'
  | 'startPasskeySignIn'
  | 'finishPasskeySignIn'
  | 'startPasskeyJoin'
  | 'finishPasskeyJoin'
  | 'startRecovery'
  | 'finishRecovery'
  | 'startProof'
  | 'seeWaysIn'
  | 'startPasskey'
  | 'finishPasskey'
  | 'removePasskey'
  | 'addPassword'
  | 'newRecoveryCode'

function enterWithCode(entered: EnteredWithCode | ErrorCode, setSession: (token: string) => void) {
  const { recoveryCode, ...session } = orRefused(entered)
  return { person: enter(session, setSession), recoveryCode }
}
