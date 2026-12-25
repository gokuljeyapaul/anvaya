import type { ErrorCode } from '@anvaya/shared'
import type { EnteredWithCode, Passkeys } from '../core/passkeys'
import { allow, DONE, enter, orRefused } from './results'
import type { RefuseLink } from './results'
import type { Handlers } from './types'

export function createPasskeyHandlers(
  { waysIn, ...passkeys }: Passkeys,
  refuseLink: RefuseLink,
): Pick<Handlers, PasskeyEndpoint> {
  return {
    startPasskeyAccount: async (input, { address }) => orRefused(await passkeys.startAccount(input, address)),
    finishPasskeyAccount: async (input, { address, setSession }) =>
      enterWithCode(await passkeys.finishAccount(input, address), setSession),
    startPasskeySignIn: () => passkeys.startSignIn(),
    finishPasskeySignIn: async (input, { setSession }) => enter(await passkeys.finishSignIn(input), setSession),

    startPasskeyJoin: async (_input, { address, invitation }) => {
      const asked = await passkeys.startJoin(invitation, address)
      return asked === 'link_unusable' ? refuseLink(address) : orRefused(asked)
    },
    finishPasskeyJoin: async (input, { address, invitation, setSession }) => {
      const joined = await passkeys.finishJoin(invitation, input, address)
      return joined === 'link_unusable' ? refuseLink(address) : enterWithCode(joined, setSession)
    },
    startRecovery: async (input, { address }) => orRefused(await passkeys.startRecovery(input, address)),
    finishRecovery: async (input, { address, phone, setSession }) =>
      enterWithCode(await passkeys.finishRecovery(input, { address, phone }), setSession),

    finishPasswordReset: async (input, { address, phone, setPhone }) => {
      const chosen = await passkeys.finishPasswordReset(input, { address, phone })
      if (!chosen) return refuseLink(address)
      setPhone(chosen.phone)
      return DONE
    },
    signOutOthers: async (_input, { caller, ...here }) => {
      await waysIn.signOutOthers(caller.personId, here)
      return DONE
    },

    startProof: (input, { caller }) => waysIn.startProof(input, caller.personId),
    seeWaysIn: (_input, { caller }) => waysIn.see(caller.personId),
    startPasskey: async (input, { caller, address }) =>
      orRefused(await waysIn.startPasskey(caller.personId, input, address)),
    finishPasskey: async (input, { caller }) => orRefused(await waysIn.finishPasskey(caller.personId, input)),
    removePasskey: async (input, { caller, ...here }) => {
      allow(await waysIn.removePasskey(caller.personId, input, here), 'removed')
      return DONE
    },
    addPassword: async (input, { caller, setPhone, ...here }) => {
      const { phone, recoveryCode } = orRefused(await waysIn.setPassword(caller.personId, input, here))
      setPhone(phone)
      return { recoveryCode }
    },
    newRecoveryCode: async (input, { caller, address }) =>
      orRefused(await waysIn.newRecoveryCode(caller.personId, input, address)),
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
  | 'finishPasswordReset'
  | 'signOutOthers'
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
