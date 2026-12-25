import type { Circle } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import { PASSWORD } from './circles'
import { joins } from './invitations'
import { ARJUN, must } from './people'
import { finishAccount, inviteByName, joinWithPasskey, startAccount } from './passkeys'
import { newPhone } from './software-passkey'
import type { World } from './world'

/** How many new accounts one home can open in a day. */
export const FROM_ONE_HOME = 10
export const TOO_MANY = { ok: false, error: 'too_many_tries' }

export const emailOf = (name: string) => `${name.toLowerCase().replaceAll(' ', '-')}@example.com`
export const signsUp = (call: Call, name: string, email = emailOf(name)): Promise<Result<unknown>> =>
  call('signUp', { ...ARJUN, name, email, password: PASSWORD })

export async function signsUpWithPasskey(call: Call, name: string): Promise<Result<unknown>> {
  const started = await startAccount(call, name)
  return started.ok ? finishAccount(call, name, await newPhone().create(started.data.options)) : started
}

/** Whoever invites, from somewhere else. */
export interface Inviter {
  arjun: Call
  circle: Pick<Circle, 'id'>
}
type Opens = (call: Call, name: string, inviter: Inviter) => Promise<Result<unknown>>

/** Every way to open an account. A new one belongs here. */
export const DOORS: [how: string, opens: Opens][] = [
  ['with a password', (call, name) => signsUp(call, name)],
  ['with a passkey', (call, name) => signsUpWithPasskey(call, name)],
  [
    'by joining with a password',
    async (call, name, { arjun, circle }) =>
      joins(call, await inviteByName(arjun, circle, name), { email: emailOf(name), password: PASSWORD }),
  ],
  [
    'by joining with a passkey',
    async (call, name, { arjun, circle }) => joinWithPasskey(call, await inviteByName(arjun, circle, name)),
  ],
]

/** So many people of one home open an account, one after another. */
export async function moveIn(world: Pick<World, 'browser'>, home: string, count: number, name = 'Cousin') {
  for (let n = 1; n <= count; n += 1) must(await signsUp(world.browser(undefined, home), `${name} ${String(n)}`))
}
