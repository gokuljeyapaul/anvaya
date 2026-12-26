import type { Circle, PersonId, Scene, TurnId } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import { newPerson, relativeIn, send, setRole } from './circles'
import type { Someone } from './circles'
import type { List } from './home'
import { appaAnswers, ask, must, QUESTION } from './people'
import type { Asks, Proof } from './passkeys'
import type { GetOptions } from './software-passkey'
import type { World } from './world'

type Home = Pick<Circle, 'id'>

export const AGE_BANDS = ['0-3', '4-6', '7-9', '10-12']
export interface Child {
  id: string
  circleId: string
  name: string
  ageBand: string
}
/** All that a child ever gets of a story. */
export interface ChildStory {
  turnId: string
  title: string
  /** What the teller is called. */
  from: string
  url: string
  expiresAt: string
  /** The approved show, or nothing. */
  scenes: Scene[]
}
export interface Preview {
  story: ChildStory
  /** Says exactly what was seen. Only this puts it on the shelf. */
  mark: string
}
export interface OnShelf {
  turnId: string
  title: string
  /** False when it has changed, so the child can't open it until the adult has looked again. */
  isOpen: boolean
}
export type ChildStoryCard = Pick<ChildStory, 'turnId' | 'title' | 'from'>

/** How many profiles one adult can keep. */
export const CHILDREN_MAX = 12

export const NOT_FOUND = { ok: false, error: 'not_found' }
export const VIEW_OPEN = { ok: false, error: 'child_view_open' }

export const KAVYA = { name: 'Kuttima', ageBand: '4-6', iAmTheirGuardian: true }
/** Made in a circle, and allowed there at once, as most tests need it. */
export async function createChild(call: Call, circle: Home, about: object = KAVYA): Promise<Result<Child>> {
  const made = await send<Child>(call, 'createChild', { circleId: circle.id, ...about })
  if (made.ok) await letsIn(call, made.data.id, circle)
  return made
}
/** Whatever needs it, and wasn't allowed, will say so itself. */
export const letsIn = (call: Call, childId: string, { id }: Home) =>
  send<object>(call, 'allowChild', { childId, circleId: id })
export const seeChildren = (call: Call) => send<List<Child>>(call, 'seeChildren', {})
export const updateChild = (call: Call, childId: string, about: object) =>
  send<Child>(call, 'updateChild', { childId, ...about })
export const removeChild = (call: Call, childId: string) => send<object>(call, 'removeChild', { childId })

export const TITLE = 'The tooth tree'
export const previewFor = (call: Call, childId: string, turnId: string, title = TITLE) =>
  send<Preview>(call, 'previewForChild', { childId, turnId, title })
export const putOnShelf = (call: Call, childId: string, turnId: string, mark: string, title = TITLE) =>
  send<object>(call, 'putOnShelf', { childId, turnId, title, mark })
export const seeShelf = (call: Call, childId: string) => send<List<OnShelf>>(call, 'seeShelf', { childId })
export const takeOffShelf = (call: Call, childId: string, turnId: string) =>
  send<object>(call, 'takeOffShelf', { childId, turnId })

/** What the phone in their hand hears about itself. `secondsLeft` is only there with a time limit, or when it is over. */
export interface View {
  name: string
  secondsLeft?: number
  endedByParent?: true
}
export const openView = (call: Call, childId: string, timeLimit?: string) =>
  send<View>(call, 'openChildView', { childId, ...(timeLimit !== undefined && { timeLimit }) })
/** Whose shelf the phone in their hand shows. */
export const seeView = (call: Call) => send<View>(call, 'seeChildView', {})
/** For a parent, about their own phones. */
export interface ChildPhones {
  openOn: { until: string | null }[]
  lastTimeLimit: string | null
}
export const seePhones = (call: Call, childId: string) => send<ChildPhones>(call, 'seeChildPhones', { childId })
export const endViews = (call: Call, childId: string) => send<object>(call, 'endChildViews', { childId })
export const seeStories = (call: Call) => send<List<ChildStoryCard>>(call, 'seeChildStories', {})
export const seeStory = (call: Call, turnId: string) => send<ChildStory>(call, 'seeChildStory', { turnId })
export const startLeaving = (call: Call) => send<Asks<GetOptions>>(call, 'startLeavingChildView', {})
export const leaveView = (call: Call, proof: Proof) => send<object>(call, 'leaveChildView', { proof })

/** Looks first, and then puts it on the shelf. */
export async function shelves(call: Call, childId: string, turnId: string, title = TITLE): Promise<void> {
  const { mark } = must(await previewFor(call, childId, turnId, title))
  must(await putOnShelf(call, childId, turnId, mark, title))
}

export interface Household {
  /** Asks Appa for his stories, and confirms that it is him. */
  arjun: Someone
  /** The mother of the child, and a core member. */
  meera: Someone
  circle: Circle
  appaId: PersonId
  child: Child
  storyId: TurnId
}

/** Appa told a gentle story, and Meera has made a profile for her child. Nothing is on the shelf. */
export async function withAChild(world: World): Promise<Household> {
  const arjun = await newPerson(world, 'Arjun')
  const teller = { name: 'Raman', callName: 'Appa', language: 'ta-IN' } as const
  const circle = must(await arjun.call('startCircle', { name: 'Raman family', teller }))
  const appaId = circle.members.find(({ joined }) => !joined)?.id ?? arjun.id
  const meera = await relativeIn(world, circle, 'Meera')
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const { storyId } = await tellsAStory(world, { arjun, circle }, { by: appaId })
  const child = must(await createChild(meera.call, circle))
  return { arjun, meera, circle, appaId, child, storyId }
}

/** Another elder who has never signed in. A private link works for a first story only. */
async function anElderIn(world: World, circle: Home): Promise<PersonId> {
  const add = `with elder as (insert into person (name, language) values ('Lakshmi', 'ta-IN') returning id)
    insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from elder returning person_id as id`
  const { rows } = await world.db.query<{ id: PersonId }>(add, [circle.id])
  const [elder] = rows
  if (!elder) throw new Error('An insert returned no id')
  return elder.id
}

/** As the family hears it: understood, judged and confirmed, but with no show yet. */
export async function tellsAStory(
  world: World,
  { arjun, circle }: Pick<Household, 'arjun' | 'circle'>,
  { aiAllowed = true, confirmed = true, by }: { aiAllowed?: boolean; confirmed?: boolean; by?: PersonId } = {},
) {
  const tellerId = by ?? (await anElderIn(world, circle))
  const question = { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: true }
  const { thread, linkUrl } = must(await ask(arjun.call, question))
  await appaAnswers(world, linkUrl, aiAllowed, false)
  await world.settle()
  const { turns } = must(await arjun.call('seeThread', { threadId: thread.id }))
  const story = turns.find(({ kind }) => kind === 'story')
  if (!story) throw new Error('There is no story in this thread')
  if (confirmed) must(await arjun.call('confirmSpeaker', { turnId: story.id }))
  return { storyId: story.id, thread, linkUrl }
}

/** Arjun shares these scenes of the show. */
export const approves = async ({ arjun, storyId }: Household, keepScenes: number[]) =>
  must(await arjun.call('directShow', { turnId: storyId, status: 'approved', keepScenes }))

/** A phone in the child's hand, with one story on the shelf. */
export async function handedOver(world: World, timeLimit?: string): Promise<Household & { phone: Call }> {
  const family = await withAChild(world)
  await shelves(family.meera.call, family.child.id, family.storyId)
  must(await openView(family.meera.call, family.child.id, timeLimit))
  return { ...family, phone: family.meera.call }
}
