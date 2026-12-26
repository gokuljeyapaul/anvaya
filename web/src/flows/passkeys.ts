import type { NewPasskey, UsedPasskey } from '@anvaya/shared'

/** What makes and uses passkeys. Whoever says no, or whose phone can't, makes `create` and `use` throw. */
export interface Passkeys {
  /** Whether to offer one here. */
  possible: () => boolean | Promise<boolean>
  /** How its owner tells it from their others. */
  deviceName: () => string
  /** They take `options` just as the backend gave them. */
  create: (options: object) => Promise<NewPasskey>
  use: (options: object) => Promise<UsedPasskey>
}

/** Older phones know passkeys, but not how to read what we send. They get the password. */
const canRead = () => typeof PublicKeyCredential === 'function' && 'parseCreationOptionsFromJSON' in PublicKeyCredential

const DEVICES = ['iPhone', 'iPad', 'Android', 'Windows', 'Mac', 'Linux']

export const browserPasskeys: Passkeys = {
  possible: async () => canRead() && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()),
  deviceName: () => DEVICES.find((device) => navigator.userAgent.includes(device)) ?? 'Browser',
  async create(options) {
    const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(
      options as PublicKeyCredentialCreationOptionsJSON,
    )
    return written(await navigator.credentials.create({ publicKey })) as NewPasskey
  },
  async use(options) {
    const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options as PublicKeyCredentialRequestOptionsJSON)
    return written(await navigator.credentials.get({ publicKey })) as UsedPasskey
  },
}

function written(made: Credential | null): unknown {
  if (!(made instanceof PublicKeyCredential)) throw new Error('No passkey was given')
  return made.toJSON()
}
