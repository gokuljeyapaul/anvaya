import type { Circle, Named, Output, PersonId, RequestInput, Turn } from '@anvaya/shared'
import { expect } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import type { World } from './world'
import { joins } from './invitations'
import { WEBM } from './made/voices'

export const ARJUN = { name: 'Arjun', email: 'arjun@example.com', password: 'murukku-1996', language: 'en-IN' } as const
export const FAMILY = {
  name: 'Raman family',
  teller: { name: 'Raman', callName: 'Appa', language: 'ta-IN' },
} as const

/** The data from a call that must have worked. */
export function must<T>(result: Result<T>): T {
  expect(result).toMatchObject({ ok: true })
  if (!result.ok) throw new Error('Unreachable')
  return result.data
}

export async function arjunStartsACircle(world: Pick<World, 'browser'>): Promise<{ arjun: Call; circle: Circle }> {
  const arjun = world.browser()
  must(await arjun('signUp', ARJUN))
  return { arjun, circle: must(await arjun('startCircle', FAMILY)) }
}

export const QUESTION = { kind: 'text', text: 'What trouble did I cause when I was small?' } as const

/** `withoutJoining` is the core member's choice: may this be answered from a private link? */
export function ask(
  call: Call,
  input: Omit<RequestInput<'ask'>, 'withoutJoining'> & { withoutJoining: boolean },
): Promise<Result<Output<'ask'>>> {
  return call('ask', input)
}

export interface Asked extends Output<'ask'> {
  arjun: Call
  circle: Circle
}

export async function arjunAsksAppa(world: Pick<World, 'browser'>): Promise<Asked> {
  const { arjun, circle } = await arjunStartsACircle(world)
  return {
    arjun,
    circle,
    ...must(
      await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }),
    ),
  }
}

/** Appa records and sends, the way the answering page does. */
export async function appaAnswers(world: World, linkUrl: string, aiAllowed = false, isFine = true): Promise<string> {
  const appa = world.browser(linkUrl)
  const { audioId, uploadUrl } = must(await appa('startAnswerUpload', WEBM))
  world.upload(uploadUrl)
  must(await appa('answer', { audioId, aiAllowed }))
  if (aiAllowed && isFine) await foundFineAlready(world)
  return audioId
}

export function appaIn(circle: Circle): Circle['members'][number]['id'] {
  const appa = circle.members.find((member) => member.callName === 'Appa')
  if (!appa) throw new Error('Appa is not in this circle')
  return appa.id
}

/** Whoever started it. Nobody else has joined yet. */
export function arjunIn(circle: Circle): PersonId {
  const arjun = circle.members.find(({ joined }) => joined)
  if (!arjun) throw new Error('Arjun is not in this circle')
  return arjun.id
}

/**
 * With a yes to AI, others can't hear a story before it is written down and looked at. A test that isn't about this goes
 * on at once, with all of the AI's work still to come.
 */
const foundFineAlready = ({ db }: World) =>
  db.query(
    `update safety_check set status = 'fine', pending = null, opened_at = now()
      where status = 'checking' and exists (select 1 from job where turn_id = safety_check.turn_id)`,
  )

/** Appa's story, told with his permission to use AI. Nothing has been understood yet. `isFine` is false to see how it is looked at. */
export async function appaTellsAStory(world: World, isFine = true): Promise<Asked> {
  const asked = await arjunAsksAppa(world)
  await appaAnswers(world, asked.linkUrl, true, isFine)
  return asked
}

/** The story in a thread, as the person who asked sees it. */
export async function storyIn({ arjun, thread }: Asked): Promise<Turn> {
  const { turns } = must(await arjun('seeThread', { threadId: thread.id }))
  const story = turns.find((turn) => turn.kind === 'story')
  if (!story) throw new Error('There is no story in this thread')
  return story
}

/** Whoever said it, by their own name, also after they left. The name is null once they have closed their account. */
export function authorOf(turn: object): Named {
  const { author } = turn as { author?: Named }
  expect(author, 'who said it').toBeDefined()
  return author ?? { personId: '' as PersonId, name: null }
}

/** Someone else in the circle, already signed in. Joining by invitation is tested on its own. */
export async function cousinIn(world: World, circle: Circle): Promise<Call> {
  const cousin = world.browser()
  const { id } = must(await cousin('signUp', { ...ARJUN, name: 'Meera', email: 'meera@example.com' }))
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circle.id,
    id,
  ])
  return cousin
}

/** Amma has never told a story, so she gets a private link of her own. */
export async function arjunAsksAmma({ arjun }: Pick<Asked, 'arjun'>): Promise<Output<'ask'>> {
  const teller = { name: 'Lakshmi', callName: 'Amma', language: 'ta-IN' } as const
  const circle = must(await arjun('startCircle', { name: "Amma's side", teller }))
  const amma = circle.members.find((member) => member.callName === 'Amma')
  if (!amma) throw new Error('Amma is not in this circle')
  return must(await ask(arjun, { circleId: circle.id, tellerId: amma.id, question: QUESTION, withoutJoining: true }))
}

export const APPA_LOGIN = { email: 'appa@example.com', password: 'tooth-tree-1996' } as const

/** Arjun invites Appa by email, and Appa joins from it. */
export async function appaJoins(world: World, { arjun, thread }: Asked): Promise<Call> {
  const who = { kind: 'already_here', personId: thread.teller.personId } as const
  must(await arjun('invite', { circleId: thread.circleId, email: APPA_LOGIN.email, who }))
  await world.settle()
  const appa = world.browser()
  must(await joins(appa, invitationToken(world), { password: APPA_LOGIN.password }))
  return appa
}

/** The token in the latest invitation email. */
export function invitationToken(world: World): string {
  const link = /https:\S+\/join#(\w+)/.exec(world.email.sent.at(-1)?.text ?? '')
  if (!link?.[1]) throw new Error('No invitation has been sent')
  return link[1]
}

export const PAATI = { name: 'Kamala', callName: 'Paati', language: 'ta-IN' } as const
export const PAATI_LOGIN = { email: 'paati@example.com', password: 'coffee-at-dawn' } as const

/** Arjun invites Paati, who is new to the circle. Gives back the token from her email. */
export async function arjunInvitesPaati(world: World, { arjun, circle }: Pick<Asked, 'arjun' | 'circle'>) {
  const who = { kind: 'new', ...PAATI } as const
  must(await arjun('invite', { circleId: circle.id, email: PAATI_LOGIN.email, who }))
  await world.settle()
  return invitationToken(world)
}
