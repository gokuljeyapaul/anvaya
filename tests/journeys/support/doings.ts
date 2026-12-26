import type { Circle, Letter, Output, PersonId, Post, RequestInput, Turn } from '@anvaya/shared'
import { jpeg } from '../../support/made/jpeg'
import { VOICES } from '../../support/made/voices'
import { webm } from '../../support/made/webm'
import type { Bytes } from '../../support/made/bytes'
import type { Journey } from './journey'
import type { Person } from './person'
import type { Phone } from './phone'
import type { Place } from './place'

type Home = Pick<Circle, 'id'>

export const APPA = { name: 'Raman', callName: 'Appa', language: 'ta-IN' } as const

/** Invites somebody new without an email, and gives back the link to pass on. */
export async function invites(person: Person, circle: Home, name: string): Promise<string> {
  const who = { kind: 'new', name, callName: name, language: 'en-IN' } as const
  const { linkUrl } = await person.does('invite', { circleId: circle.id, who })
  if (linkUrl === null) throw new Error('There was no link to pass on')
  return linkUrl
}

/** The link to one of our pages in the last email that has one. */
export function linkIn(emails: string[], page: 'join' | 'reset-password'): string {
  const links = emails.flatMap((text) => [...text.matchAll(/https?:\S+#[\w-]+/g)].map(([link]) => link))
  const link = links.findLast((one) => one.includes(`/${page}#`))
  if (link === undefined) throw new Error(`No email has a link to /${page}`)
  return link
}

export interface Ramans {
  /** Runs the circle. */
  arjun: Person
  meera: Person
  ravi: Person
  /** Was in it once, and was taken out. */
  vikram: Person
  /** Has a circle of her own, and has nothing to do with this one. */
  nila: Person
  circle: Circle
  appaId: PersonId
}

/** A family of three with accounts and Appa without, somebody who was taken out, and a neighbour. */
export async function theRamans(journey: Journey): Promise<Ramans> {
  const arjun = await journey.arrives('Arjun')
  const circle = await arjun.does('startCircle', { name: 'Raman family', teller: APPA })
  const comes = async (name: string) => journey.joins(name, await invites(arjun, circle, name))
  const [meera, ravi, vikram] = [await comes('Meera'), await comes('Ravi'), await comes('Vikram')]
  await arjun.does('removeMember', { circleId: circle.id, personId: vikram.id })
  const nila = await journey.arrives('Nila')
  await nila.does('startCircle', { name: 'The Pillais' })
  return { arjun, meera, ravi, vikram, nila, circle, appaId: withoutAccount(circle) }
}

export function withoutAccount({ members }: Circle): PersonId {
  const found = members.find(({ joined }) => !joined)
  if (!found) throw new Error('Everybody here has an account')
  return found.id
}

export const posts = (
  person: Person,
  text: string | null,
  circles: Home[] = [],
  more: Partial<RequestInput<'createPost'>> = {},
): Promise<Post> =>
  person.does('createPost', { text, mediaIds: [], happened: null, circleIds: circles.map(({ id }) => id), ...more })

/** Looks at who would see it, and says yes to just that. Whoever may not share it can't look either. */
export async function shares(person: Person, thing: { postId: string } | { memoryId: string }, circle: Home) {
  const circleId = circle.id
  if ('postId' in thing) {
    const { mark } = await person.does('seePostSharing', { ...thing, circleId })
    return person.does('sharePost', { ...thing, circleId, mark })
  }
  const { mark } = await person.does('seeMemorySharing', { ...thing, circleId })
  return person.does('shareMemory', { ...thing, circleId, mark })
}

/** What was private, or is for a child, waits ten minutes. After that the others see it. */
export async function theWaitGoesBy(place: Place): Promise<void> {
  await place.minutesPass(9)
  await place.minutesPass(2)
}

type NewLetter = RequestInput<'sendLetter'>
export const letterTo = (circle: Home, to: Pick<Person, 'id'> | 'everyone', more: Partial<NewLetter>): NewLetter => ({
  circleId: circle.id,
  to: to === 'everyone' ? to : { personId: to.id },
  text: null,
  mediaIds: [],
  sendAs: 'now',
  ...more,
})
export const writes = (
  person: Person,
  circle: Home,
  to: Pick<Person, 'id'> | 'everyone',
  more: Partial<NewLetter>,
): Promise<Letter> => person.does('sendLetter', letterTo(circle, to, more))

export const QUESTION = 'What trouble did I cause when I was small?'
export const asks = (
  person: Person,
  circle: Home,
  tellerId: string,
  { text = QUESTION, withoutJoining = false } = {},
): Promise<Output<'ask'>> =>
  person.does('ask', { circleId: circle.id, tellerId, question: { kind: 'text', text }, withoutJoining })

type Kind = RequestInput<'startMedia'>['kind']
const VOICE = () => VOICES['audio/wav']?.() ?? new Uint8Array()
const FILES: Record<Exclude<Kind, 'voice_sample'>, [contentType: string, file: () => Bytes]> = {
  picture: ['image/jpeg', () => jpeg()],
  page: ['image/jpeg', () => jpeg({ orientation: 1 })],
  voice: ['audio/wav', VOICE],
  video: ['video/webm', () => webm()],
}

/** Sends a file, and waits until Anvaya has looked at it. */
export async function sends(
  place: Place,
  person: Phone,
  kind: Kind,
  [contentType, make]: [string, () => Bytes] = kind === 'voice_sample' ? FILES.voice : FILES[kind],
): Promise<string> {
  const file = make()
  const { mediaId, uploadUrl } = await person.does('startMedia', { kind, contentType, bytes: file.length })
  await place.put(uploadUrl, file, contentType)
  await person.does('finishMedia', { mediaId, status: 'sent' })
  await place.eventually(async () => {
    const { status } = await person.does('seeMedia', { mediaId })
    if (status === 'waiting') throw new Error('The file is still being looked at')
  })
  return mediaId
}

/** Records something for a question or a reply, and sends the sound. */
export async function records(place: Place, phone: Phone, isAnswer = false): Promise<string> {
  const file = VOICE()
  const about = { contentType: 'audio/wav', bytes: file.length } as const
  const { audioId, uploadUrl } = await phone.does(isAnswer ? 'startAnswerUpload' : 'startUpload', about)
  await place.put(uploadUrl, file, about.contentType)
  return audioId
}

/** Appa opens his link, talks and sends, on a phone where nobody has an account. */
export async function answers(journey: Journey, linkUrl: string, aiAllowed = false): Promise<Phone> {
  const phone = journey.phone("Appa's phone", linkUrl)
  await phone.does('answer', { audioId: await records(journey.place, phone, true), aiAllowed })
  return phone
}

/** The last thing of a kind that was said in a thread, as somebody sees it. */
export async function lastIn(person: Phone, threadId: string, kind: Turn['kind'] = 'story'): Promise<Turn> {
  const { turns } = await person.does('seeThread', { threadId })
  const found = turns.findLast((turn) => turn.kind === kind)
  if (!found) throw new Error(`There is no ${kind} in this thread`)
  return found
}

export interface Told {
  threadId: string
  storyId: string
}

/** Arjun asks, Appa answers from his link, and Arjun says that it is him. With AI, it waits until that is done. */
export async function appaTells(
  journey: Journey,
  { arjun, circle, appaId }: Pick<Ramans, 'arjun' | 'circle' | 'appaId'>,
  aiAllowed = false,
): Promise<Told> {
  const { thread, linkUrl } = await asks(arjun, circle, appaId, { withoutJoining: true })
  await answers(journey, linkUrl, aiAllowed)
  const story = await journey.place.eventually(async () => {
    const story = await lastIn(arjun, thread.id)
    if (aiAllowed && story.understanding?.status !== 'ready') throw new Error('The story is still being written down')
    return story
  })
  await arjun.does('confirmSpeaker', { turnId: story.id })
  return { threadId: thread.id, storyId: story.id }
}
