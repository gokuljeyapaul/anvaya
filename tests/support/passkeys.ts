import type { Circle, Person, PersonId } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import { send } from './circles'
import { hoursPass } from './events'
import { must } from './people'
import { newPhone } from './software-passkey'
import type { CreateOptions, GetOptions, PasskeyAnswer, Phone, Trick } from './software-passkey'
import type { World } from './world'
import { holding } from './browser'

export const WRONG = { ok: false, error: 'wrong_credentials' }
export const UNUSABLE = { ok: false, error: 'link_unusable' }
export const SIGNED_OUT = { ok: false, error: 'sign_in_required' }

export interface Asks<Options> {
  options: Options
}
/** The code is shown here and never again. */
export interface Entered {
  person: Person
  recoveryCode: string
}
export interface Passkey {
  id: string
  name: string
  addedAt: string
}
export interface WaysIn {
  passkeys: Passkey[]
  hasPassword: boolean
  hasRecoveryCode: boolean
  recoveryCodeMadeAt: string | null
}
/** Shown at the very moment of a change. An open session is not enough. */
export type Proof = { password: string } | { passkey: PasskeyAnswer }
/** What a proof can be asked for. It is good for nothing else. */
export type Change =
  | 'add_passkey'
  | 'remove_passkey'
  | 'add_password'
  | 'new_recovery_code'
  | 'close_account'
  | 'close_circle'
  | 'be_admin'

const LANGUAGE = 'ta-IN'

export const startAccount = (call: Call, name: string) =>
  send<Asks<CreateOptions>>(call, 'startPasskeyAccount', { name, language: LANGUAGE })
export const finishAccount = (call: Call, name: string, passkey: PasskeyAnswer) =>
  send<Entered>(call, 'finishPasskeyAccount', {
    name,
    language: LANGUAGE,
    passkeyName: `${name}'s phone`,
    passkey,
  })

export const startSignIn = (call: Call) => send<Asks<GetOptions>>(call, 'startPasskeySignIn', {})
export const finishSignIn = (call: Call, passkey: PasskeyAnswer) =>
  send<Person>(call, 'finishPasskeySignIn', { passkey })

export const startJoin = (call: Call, token: string) =>
  send<Asks<CreateOptions>>(holding(call, token), 'startPasskeyJoin', {})
export const finishJoin = (call: Call, token: string, passkey: PasskeyAnswer) =>
  send<Entered>(holding(call, token), 'finishPasskeyJoin', { passkeyName: 'My phone', passkey })

export const startRecovery = (call: Call, code: string) => send<Asks<CreateOptions>>(call, 'startRecovery', { code })
export const finishRecovery = (call: Call, code: string, passkey: PasskeyAnswer) =>
  send<Entered>(call, 'finishRecovery', { code, passkeyName: 'My new phone', passkey })

export const startProof = (call: Call, change: Change) => send<Asks<GetOptions>>(call, 'startProof', { for: change })
export const waysIn = (call: Call) => send<WaysIn>(call, 'seeWaysIn', {})
export const startPasskey = (call: Call, proof: Proof) => send<Asks<CreateOptions>>(call, 'startPasskey', { proof })
export const finishPasskey = (call: Call, name: string, passkey: PasskeyAnswer) =>
  send<Passkey>(call, 'finishPasskey', { passkeyName: name, passkey })
export const removePasskey = (call: Call, passkeyId: string, proof: Proof) =>
  send<object>(call, 'removePasskey', { passkeyId, proof })
export const addPassword = (call: Call, login: { email: string; password: string }, proof: Proof) =>
  send<{ recoveryCode: string | null }>(call, 'addPassword', { ...login, proof })
/** The same request replaces a password, and the recovery code if there was one. Only here is the recovery code a proof as well. */
export const changePassword = (call: Call, password: string, proof: Proof | { recoveryCode: string }) =>
  send<{ recoveryCode: string | null }>(call, 'addPassword', { password, proof })
/** Every other phone. */
export const signOutOthers = (call: Call) => send<object>(call, 'signOutOthers', {})
export const newRecoveryCode = (call: Call, proof: Proof) =>
  send<{ recoveryCode: string }>(call, 'newRecoveryCode', { proof })
export const closeWithPasskey = (call: Call, passkey: PasskeyAnswer) =>
  send<object>(call, 'closeAccount', { proof: { passkey } })

export interface PasskeyPerson {
  call: Call
  phone: Phone
  id: PersonId
  recoveryCode: string
}

/** Someone with a name and a passkey, and no email. */
export async function passkeyPerson(
  world: Pick<World, 'browser'>,
  name: string,
  trick?: Trick,
): Promise<PasskeyPerson> {
  const [call, phone] = [world.browser(), newPhone()]
  const { options } = must(await startAccount(call, name))
  const { person, recoveryCode } = must(await finishAccount(call, name, await phone.create(options, trick)))
  return { call, phone, id: person.id, recoveryCode }
}

/** The whole of signing in, as one press of a button. */
export async function signInWith(call: Call, phone: Phone, trick?: Trick & { with?: string }): Promise<Result<Person>> {
  const { options } = must(await startSignIn(call))
  return finishSignIn(call, await phone.get(options, trick))
}

export async function proofBy(
  { call, phone }: Pick<PasskeyPerson, 'call' | 'phone'>,
  change: Change,
  trick?: Trick,
): Promise<{ passkey: PasskeyAnswer }> {
  const { options } = must(await startProof(call, change))
  return { passkey: await phone.get(options, trick) }
}

/** Comes back with a recovery code, on a new phone. */
export async function recoverWith(call: Call, code: string, phone = newPhone()): Promise<Result<Entered>> {
  const started = await startRecovery(call, code)
  return started.ok ? finishRecovery(call, code, await phone.create(started.data.options)) : started
}

/** Puts a passkey on another phone, for someone who is signed in. */
export async function addPhone(call: Call, name: string, proof: Proof): Promise<{ phone: Phone; passkey: Passkey }> {
  const phone = newPhone()
  const { options } = must(await startPasskey(call, proof))
  return { phone, passkey: must(await finishPasskey(call, name, await phone.create(options))) }
}

/** Invites somebody new by name only, and gives back the token in the link to pass on. */
export async function inviteByName(call: Call, circle: Pick<Circle, 'id'>, name: string): Promise<string> {
  const who = { kind: 'new', name, callName: name, language: 'ta-IN' }
  const invited = must(await send<{ linkUrl?: string | null }>(call, 'invite', { circleId: circle.id, who }))
  const [, token] = /^https:\/\/anvaya\.test\/join#([\w-]{32,})$/.exec(invited.linkUrl ?? '') ?? []
  if (token === undefined) throw new Error('Nobody was given a link to pass on')
  return token
}

export async function joinWithPasskey(call: Call, token: string, phone = newPhone()): Promise<Result<Entered>> {
  const started = await startJoin(call, token)
  return started.ok ? finishJoin(call, token, await phone.create(started.data.options)) : started
}

/** For what phones were asked to sign, whether it was answered or not. */
export async function minutesPass(world: Pick<World, 'db' | 'minutesLater'>, minutes: number): Promise<void> {
  world.minutesLater(minutes)
  await hoursPass(world.db, minutes / 60, ['passkey_challenge'])
}
