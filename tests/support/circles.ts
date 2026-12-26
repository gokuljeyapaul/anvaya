import { contract } from '@anvaya/shared'
import type { Circle, Member, Named, Output, Person, PersonId, RequestInput } from '@anvaya/shared'
import { expect } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { ARJUN } from './people'
import type { World } from './world'

export interface City {
  name: string
  country: string
}
export type Profile = Person & { city: City | null; timeZone: string | null; pictureId: string | null }
export type Role = 'core' | 'member'
/** Someone as the rest of the circle sees them. */
export type Relative = Omit<Member, 'role' | 'invitedBy'> & {
  role: Role
  invitedBy: Named | null
  city: City | null
  pictureId: string | null
}

/** Says which endpoint is missing, instead of failing somewhere inside the client. */
export function send<T>(call: Call, name: string, input: object): Promise<Result<T>> {
  expect(Object.keys(contract), 'the contract').toContain(name)
  return (call as unknown as (name: string, input: object) => Promise<Result<T>>)(name, input)
}

export const seeProfile = (call: Call) => send<Profile>(call, 'seeProfile', {})
export const updateProfile = (call: Call, input: object) =>
  send<Profile>(call, 'updateProfile', { pictureId: null, ...input })
export const setRole = (call: Call, circle: Pick<Circle, 'id'>, personId: string, role: Role) =>
  send<Relative>(call, 'changeMember', { circleId: circle.id, personId, role })
/** Where someone lives who can't say so themselves, because they have never signed in. */
export const setMemberCity = (call: Call, { id }: Pick<Circle, 'id'>, personId: string, where: object) =>
  send<Relative>(call, 'changeMember', { circleId: id, personId, timeZone: null, ...where })
/** Asks without saying whether a private link is fine. */
export const askUndecided = (call: Call, question: object) => send<Output<'ask'>>(call, 'ask', question)
export const leaveCircle = (call: Call, circle: Pick<Circle, 'id'>) =>
  send<Output<'removeMember'>>(call, 'leaveCircle', { circleId: circle.id })
export const removeMember = (call: Call, circle: Pick<Circle, 'id'>, personId: PersonId) =>
  call('removeMember', { circleId: circle.id, personId })

/** A circle with nobody else in it yet. */
export const startAlone = (call: Call, name: string) => send<Circle>(call, 'startCircle', { name })

export const membersOf = async (call: Call, circle: Pick<Circle, 'id'>): Promise<Relative[]> => {
  const seen = await send<{ members: Relative[] }>(call, 'seeCircle', { circleId: circle.id })
  return seen.ok ? seen.data.members : []
}
export const coreOf = async (call: Call, circle: Pick<Circle, 'id'>) =>
  (await membersOf(call, circle)).filter(({ role }) => role === 'core').map(({ name }) => name)

export interface Someone {
  call: Call
  id: PersonId
}
const emailOf = (name: string) => `${name.toLowerCase()}@example.com`
export const PASSWORD = 'coffee-before-dawn'

/** Someone with their own account. */
export async function newPerson(world: Pick<World, 'browser'>, name: string): Promise<Someone> {
  const call = world.browser()
  const me = await call('signUp', { ...ARJUN, name, email: emailOf(name), password: PASSWORD })
  if (!me.ok) throw new Error(`${name} could not sign up: ${me.error}`)
  return { call, id: me.data.id }
}

/** Someone with an account who is already in a circle. Joining by invitation is tested on its own. */
export async function relativeIn(world: World, circle: Pick<Circle, 'id'>, name: string): Promise<Someone> {
  const someone = await newPerson(world, name)
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circle.id,
    someone.id,
  ])
  return someone
}

/** Asks someone new to join. */
export function invite(call: Call, circle: Pick<Circle, 'id'>, name: string) {
  const who = { kind: 'new', name, callName: name, language: 'ta-IN' } as const
  return call('invite', { circleId: circle.id, email: emailOf(name), who })
}

/** The token from the invitation this person was last sent. */
export async function invitationFor(world: World, name: string): Promise<string> {
  await world.settle()
  const text = world.email.sent.findLast(({ to }) => to === emailOf(name))?.text ?? ''
  const token = /\/join#([\w-]+)/.exec(text)?.[1]
  if (token === undefined) throw new Error(`${name} was never invited`)
  return token
}

/** Somebody without an account, in a circle that is there already. */
export const addMember = (call: Call, circle: Pick<Circle, 'id'>, about: Omit<RequestInput<'addMember'>, 'circleId'>) =>
  call('addMember', { circleId: circle.id, ...about })
