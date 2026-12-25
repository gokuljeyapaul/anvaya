import type { Circle, PersonId } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { membersOf, PASSWORD, relativeIn, send, setRole } from './circles'
import type { Relative, Someone } from './circles'
import { seeEnvelopes, seeLetters, sendLetter } from './letters'
import type { LetterWorld } from './letters'
import { jpeg } from './made/jpeg'
import { sends } from './media'
import { appaAnswers, appaIn, arjunStartsACircle, ask, must } from './people'
import { joinWithPasskey, passkeyPerson } from './passkeys'
import { seeCircleTimeline, seeTimeline } from './timelines'
import { atHome } from './home'
import { accepts, joins } from './invitations'

/**
 * What somebody has said about a person who was here before they joined. `invited` is whoever invited them, and hasn't
 * said it yet. Null when there is nothing to say.
 */
export type Confirmed = 'invited' | 'waiting' | 'yes' | 'no' | null
export type Known = Relative & { invitedBy?: string | null; confirmed?: Confirmed }
type Home = Pick<Circle, 'id'>

export const saysIsThem = (call: Call, circle: Home, personId: string, isThem: boolean) =>
  send<Known>(call, 'changeRelationship', { circleId: circle.id, personId, isThem })

/** One member, as somebody else in the circle sees them. */
export async function memberSeenBy(call: Call, circle: Home, personId: string): Promise<Known | undefined> {
  return (await membersOf(call, circle)).find(({ id }) => id === personId)
}

export const SECRETS = {
  question: 'Did you ever regret leaving?',
  reply: 'I never told Arjun this.',
  letter: 'He must not know I was ill.',
  later: 'The doctor called again.',
}

export interface Before {
  arjun: Call
  arjunId: PersonId
  meera: Someone
  circle: Circle
  appaId: PersonId
  /** What is between Meera and Appa. */
  threadId: string
  storyId: string
  letterId: string
  pictureId: string
  /** The same, between Arjun and Appa. */
  arjunsThreadId: string
  arjunsLetterId: string
  toAllId: string
}

/** Appa has never signed in. Arjun and Meera have each asked him something and written to him, and he answered Meera. */
export async function beforeAppaJoins(world: LetterWorld): Promise<Before> {
  const { arjun, circle } = await arjunStartsACircle(world)
  const appaId = appaIn(circle)
  const meera = await relativeIn(world, circle, 'Meera')
  must(await setRole(arjun, circle, meera.id, 'core'))

  const asks = async (call: Call, text: string) =>
    must(
      await ask(call, {
        circleId: circle.id,
        tellerId: appaId,
        question: { kind: 'text', text },
        withoutJoining: true,
      }),
    )
  const meeras = await asks(meera.call, SECRETS.question)
  await appaAnswers(world, meeras.linkUrl)
  const arjuns = await asks(arjun, 'What trouble did I cause?')

  const said = { kind: 'text', text: SECRETS.reply } as const
  must(await meera.call('reply', { threadId: meeras.thread.id, said }))
  const { turns } = must(await meera.call('seeThread', { threadId: meeras.thread.id }))
  const pictureId = await sends(world, meera.call, jpeg(), { contentType: 'image/jpeg' })
  const to = { personId: appaId }
  const letter = must(await sendLetter(meera.call, circle, { to, text: SECRETS.letter, mediaIds: [pictureId] }))
  const arjunsLetter = must(await sendLetter(arjun, circle, { to, text: 'The mangoes came.' }))
  const toAll = must(await sendLetter(meera.call, circle, { to: 'everyone', text: 'Happy Pongal, all of you!' }))
  const { me } = must(await atHome(arjun))
  return {
    arjun,
    arjunId: me.id,
    meera,
    circle,
    appaId,
    threadId: meeras.thread.id,
    storyId: turns.find(({ kind }) => kind === 'story')?.id ?? '',
    letterId: letter.id,
    pictureId,
    arjunsThreadId: arjuns.thread.id,
    arjunsLetterId: arjunsLetter.id,
    toAllId: toAll.id,
  }
}

/** A link for the place somebody already has, to pass on by hand. */
export async function linkToPlace(call: Call, circle: Home, personId: string): Promise<string> {
  const who = { kind: 'already_here', personId }
  const invited = must(await send<{ linkUrl?: string | null }>(call, 'invite', { circleId: circle.id, who }))
  return /\/join#([\w-]+)$/.exec(invited.linkUrl ?? '')?.[1] ?? ''
}

const APPA = 'appa@example.com'

/** The same, by email. */
export async function mailToPlace(world: LetterWorld, call: Call, circle: Home, personId: PersonId): Promise<string> {
  const who = { kind: 'already_here', personId } as const
  must(await call('invite', { circleId: circle.id, email: APPA, who }))
  await world.settle()
  const text = world.email.sent.findLast(({ to, text }) => to === APPA && text.includes('/join#'))?.text ?? ''
  return /\/join#([\w-]+)/.exec(text)?.[1] ?? ''
}

export interface Joined {
  call: Call
  id: PersonId
}
export type Way = (world: LetterWorld, family: Before) => Promise<Joined>

const byEmail: Way = async (world, { arjun, circle, appaId }) => {
  const call = world.browser()
  const token = await mailToPlace(world, arjun, circle, appaId)
  return { call, id: must(await joins(call, token, { password: PASSWORD })).id }
}

/** Every way to take a place somebody already has. An email that Arjun typed proves no more than a link he copied. */
export const WAYS: Record<string, Way> = {
  'by email, with a password': byEmail,
  'with an account they already had': async (world, { arjun, circle, appaId }) => {
    const call = world.browser()
    const account = { name: 'Raman', language: 'ta-IN', email: APPA, password: PASSWORD } as const
    const { id } = must(await call('signUp', account))
    must(await accepts(call, await mailToPlace(world, arjun, circle, appaId)))
    return { call, id }
  },
  'by a copied link, with a passkey': async (world, { arjun, circle, appaId }) => {
    const call = world.browser()
    return { call, id: must(await joinWithPasskey(call, await linkToPlace(arjun, circle, appaId))).person.id }
  },
  'by a copied link, with a passkey account they already had': async (world, { arjun, circle, appaId }) => {
    const { call, id } = await passkeyPerson(world, 'Raman')
    must(await accepts(call, await linkToPlace(arjun, circle, appaId)))
    return { call, id }
  },
}

/** The shortest way in, for everything that isn't about the way in. */
export const joinsAsAppa = byEmail

/** Everything an account is ever shown, as one text. */
export async function allThatIsShownTo(call: Call, circle: Home): Promise<string> {
  const shown = [
    must(await atHome(call)),
    must(await call('seeCircle', { circleId: circle.id })),
    must(await call('ourWords', { circleId: circle.id })),
    must(await seeCircleTimeline(call, circle)),
    must(await seeTimeline(call)),
    must(await seeTimeline(call, { order: 'happened' })),
    must(await seeLetters(call)),
    must(await seeEnvelopes(call)),
  ]
  return JSON.stringify(shown)
}
