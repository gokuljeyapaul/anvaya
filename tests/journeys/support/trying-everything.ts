import { contract } from '@anvaya/shared'
import type { EndpointName, ErrorCode } from '@anvaya/shared'
import { expect } from 'vitest'
import type { Phone } from './phone'

const NAMES = Object.keys(contract) as EndpointName[]
export const isForAChild = (name: EndpointName) => contract[name].access.who === 'child_view'
/** Whoever holds a link or an invitation, or opens an account, needs no session. */
export const needsNoSession = (name: EndpointName) =>
  ['anyone', 'link_holder', 'invitation_holder'].includes(contract[name].access.who)

/** Something for every part of an address, that belongs to nobody. */
const filledIn = (path: string) =>
  Object.fromEntries([...path.matchAll(/:(\w+)/g)].map(([, part = '']) => [part, crypto.randomUUID()]))

const isForAdmins = (name: EndpointName) => contract[name].access.who.startsWith('admin')

/** Asks for all there is, and has to hear the same each time. Where admins go, there is nothing for anybody. */
export async function expectAllRefused(
  phone: Phone,
  why: ErrorCode,
  except: (name: EndpointName) => boolean,
): Promise<void> {
  const others: Record<string, string> = {}
  for (const name of NAMES.filter((one) => !except(one))) {
    const result = await phone.tries(name, filledIn(contract[name].path) as never)
    const expected = isForAdmins(name) ? 'not_found' : why
    if (result.ok || result.error !== expected) others[name] = result.ok ? 'it worked' : result.error
  }
  expect(others, `what ${phone.of} should have been refused with ${why}`).toEqual({})
}
