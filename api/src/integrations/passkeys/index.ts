import type { NewPasskey, UsedPasskey } from '@anvaya/shared'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { COSEALG, decodeAttestationObject } from '@simplewebauthn/server/helpers'
import type { PasskeyPort } from '../ports'

export interface PasskeySite {
  /** The host that all our passkeys belong to. */
  siteId: string
  /** The addresses that may use them. */
  origins: string[]
}

const NAME = 'Anvaya'
/** What every phone knows. Always the same, whatever this computer can check besides. */
const KEYS = [COSEALG.ES256, COSEALG.EdDSA, COSEALG.RS256]
const FIVE_MINUTES_MS = 5 * 60 * 1000

const bytesOf = (text: string) => Uint8Array.from(Buffer.from(text, 'base64url'))

export function createPasskeyCheck({ siteId, origins }: PasskeySite): PasskeyPort {
  const expected = (challenge: string) => ({
    expectedChallenge: Buffer.from(challenge).toString('base64url'),
    expectedOrigin: origins,
    expectedRPID: siteId,
    requireUserVerification: true,
  })

  return {
    askForNew: async ({ loginId, name, except, challenge }) => ({
      options: await generateRegistrationOptions({
        rpName: NAME,
        rpID: siteId,
        // Phones show it beside the passkey.
        userName: name,
        userDisplayName: name,
        userID: Uint8Array.from(Buffer.from(loginId.replaceAll('-', ''), 'hex')),
        excludeCredentials: except.map((id) => ({ id })),
        attestationType: 'none',
        // Kept on the phone itself, so nobody has to type who they are.
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        supportedAlgorithmIDs: KEYS,
        timeout: FIVE_MINUTES_MS,
        challenge,
      }),
    }),

    askForUse: async (challenge) => ({
      options: await generateAuthenticationOptions({
        rpID: siteId,
        userVerification: 'required',
        timeout: FIVE_MINUTES_MS,
        challenge,
      }),
    }),

    challengeOf(answer) {
      const { challenge } = saidBy(answer)
      return typeof challenge === 'string' ? Buffer.from(challenge, 'base64url').toString() : null
    },

    checkNew: (answer, challenge) =>
      orNull(async () => {
        if (!isOnOurOwnPage(answer) || !isWithoutCertificate(answer)) return null
        const { verified, registrationInfo } = await verifyRegistrationResponse({
          ...expected(challenge),
          response: { ...answer, clientExtensionResults: {} },
          supportedAlgorithmIDs: KEYS,
        })
        if (!verified) return null
        const { id, publicKey } = registrationInfo.credential
        return { credentialId: id, publicKey: Buffer.from(publicKey).toString('base64url') }
      }),

    async checkUse(answer, challenge, { credentialId, publicKey }) {
      const right = await orNull(async () => {
        if (!isOnOurOwnPage(answer)) return null
        const { verified } = await verifyAuthenticationResponse({
          ...expected(challenge),
          response: { ...answer, clientExtensionResults: {} },
          // Passkeys kept on several devices never count, so what one says about it is ignored.
          credential: { id: credentialId, publicKey: bytesOf(publicKey), counter: 0 },
        })
        return verified ? true : null
      })
      return right !== null
    },
  }
}

/** The package throws for whatever is wrong, and repeats what was sent. So nothing of its errors goes any further. */
async function orNull<T>(check: () => Promise<T | null>): Promise<T | null> {
  try {
    return await check()
  } catch {
    return null
  }
}

function saidBy({ response }: NewPasskey | UsedPasskey): Record<string, unknown> {
  try {
    const said: unknown = JSON.parse(Buffer.from(response.clientDataJSON, 'base64url').toString())
    return typeof said === 'object' && said !== null ? { ...said } : {}
  } catch {
    return {}
  }
}

/** The package lets our page be used inside somebody else's, as long as the browser doesn't say whose. */
function isOnOurOwnPage(answer: NewPasskey | UsedPasskey): boolean {
  const { crossOrigin, topOrigin } = saidBy(answer)
  return (crossOrigin === undefined || crossOrigin === false) && topOrigin === undefined
}

/**
 * We never ask who made the phone. Checking a certificate that came uninvited could make us fetch an address that
 * a stranger wrote into it.
 */
function isWithoutCertificate({ response }: NewPasskey): boolean {
  const attestation = decodeAttestationObject(bytesOf(response.attestationObject))
  const kind = attestation.get('fmt')
  return kind === 'none' || (kind === 'packed' && attestation.get('attStmt').get('x5c') === undefined)
}
