import type { NewPasskey, UsedPasskey } from '@anvaya/shared'

/** True when this browser supports the passkey API. */
export function passkeysSupported(): boolean {
  return typeof window !== 'undefined' && 'PublicKeyCredential' in window
}

/** A name for this device, shown when the user manages their passkeys. */
export function deviceName(): string {
  if ('userAgentData' in navigator) {
    const data = navigator.userAgentData as { platform?: string }
    if (data.platform) return data.platform
  }
  return navigator.platform || 'My device'
}

/**
 * Runs the browser side of passkey creation. `options` is the JSON the server gave back.
 * Throws with message `'passkeys_cancelled'` when the user cancels, re-throws anything else.
 */
export async function createPasskeyCredential(options: object): Promise<NewPasskey> {
  const parsed = PublicKeyCredential.parseCreationOptionsFromJSON(
    options as Parameters<typeof PublicKeyCredential.parseCreationOptionsFromJSON>[0],
  )
  let credential: Credential | null
  try {
    credential = await navigator.credentials.create({ publicKey: parsed })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      throw new Error('passkeys_cancelled', { cause: err })
    }
    throw err
  }
  if (!credential) throw new Error('passkeys_cancelled')
  return (credential as PublicKeyCredential).toJSON() as NewPasskey
}

/**
 * Runs the browser side of passkey sign-in. Throws with message `'passkeys_cancelled'` when
 * the user cancels, re-throws anything else.
 */
export async function getPasskeyCredential(options: object): Promise<UsedPasskey> {
  const parsed = PublicKeyCredential.parseRequestOptionsFromJSON(
    options as Parameters<typeof PublicKeyCredential.parseRequestOptionsFromJSON>[0],
  )
  let credential: Credential | null
  try {
    credential = await navigator.credentials.get({ publicKey: parsed })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      throw new Error('passkeys_cancelled', { cause: err })
    }
    throw err
  }
  if (!credential) throw new Error('passkeys_cancelled')
  return (credential as PublicKeyCredential).toJSON() as UsedPasskey
}
