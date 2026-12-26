import type { AdminCase, AdminRecord, Check, Circle, Report, SafetyCategory, SafetyThing } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD, relativeIn, seeProfile, send, startAlone, updateProfile } from './circles'
import type { Someone } from './circles'
import { atHome } from './home'
import type { List, Paged } from './home'
import { daysPass } from './housekeeping'
import { seeEnvelopes, seeLetters } from './letters'
import { jpeg } from './made/jpeg'
import { sends } from './media'
import { seeCircleMemories } from './memories'
import { must } from './people'
import { seeCircleTimeline, seePosts, seeTimeline, writes } from './timelines'
import { createWorld } from './world'
import type { World, WorldOptions } from './world'

type Home = Pick<Circle, 'id'>
export interface Checked {
  check?: Check
}

export const NOT_FOUND = { ok: false, error: 'not_found' }
export const CATEGORIES = [
  'sexual',
  'intimate',
  'violence',
  'threats',
  'fraud',
  'other',
] as const satisfies SafetyCategory[]

/** How likely the first look finds something. */
export const mark = (about: SafetyCategory, sure: number) => `[[${about}:${String(sure)}]]`
export const BAD = mark('violence', 0.97)
/** Not clearly fine, so nobody else may see it. */
export const DOUBTFUL = mark('threats', 0.5)
export const CHILD = '[[child_sexual:0.4]]'
export const badPicture = (seen: string = BAD) => jpeg({ seen })

export const dispute = (call: Call, what: SafetyThing) =>
  send<object>(call, 'dispute', { what, letsAnAdminSeeIt: true })
export const report = (call: Call, what: SafetyThing, category: SafetyCategory = 'threats') =>
  send<Report>(call, 'report', { what, category })
export const seeReports = (call: Call) => send<List<Report>>(call, 'seeReports', {})
export const takeBackReport = (call: Call, reportId: string) => send<object>(call, 'takeBackReport', { reportId })
export const block = (call: Call, { id }: Pick<Someone, 'id'>) => send<object>(call, 'block', { personId: id })
export const unblock = (call: Call, { id }: Pick<Someone, 'id'>) => send<object>(call, 'unblock', { personId: id })
export const seeBlocked = (call: Call) => send<List<{ personId: string }>>(call, 'seeBlocked', {})

export const startAdmin = (call: Call, password = PASSWORD) => send<object>(call, 'startAdmin', { proof: { password } })
const lastSeen = new WeakMap<Call, Map<string, number>>()
function sees(call: Call, ...cases: AdminCase[]): void {
  const seen = lastSeen.get(call) ?? new Map<string, number>()
  for (const { id, version } of cases) seen.set(id, version)
  lastSeen.set(call, seen)
}
export async function seeCases(call: Call, paging: Paged = {}) {
  const answer = await send<List<AdminCase>>(call, 'seeCases', paging)
  if (answer.ok) sees(call, ...answer.data.items)
  return answer
}
export async function seeCase(call: Call, caseId: string) {
  const answer = await send<AdminCase>(call, 'seeCase', { caseId })
  if (answer.ok) sees(call, answer.data)
  return answer
}
export const lookAt = (call: Call, caseId: string) =>
  send<{ words: string | null; files: { url: string }[] }>(call, 'lookAtCase', { caseId })
/** Decides about what this admin saw last, as a screen does. Whoever saw nothing of it yet looks first. */
export async function decide(call: Call, caseId: string, decision: 'open' | 'closed') {
  if (lastSeen.get(call)?.get(caseId) === undefined) await seeCase(call, caseId)
  const version = lastSeen.get(call)?.get(caseId) ?? 1
  return send<object>(call, 'decideCase', { caseId, decision, version })
}
export const shutDown = (call: Call, caseId: string, of: 'account' | 'circle', how: 'now' | 'good') =>
  send<object>(call, 'shutDown', { caseId, of, for: how })
export const openAgain = (call: Call, caseId: string, of: 'account' | 'circle') =>
  send<object>(call, 'openAgain', { caseId, of })
export const takeOrder = (call: Call, order: SafetyThing) => send<AdminCase>(call, 'takeOrder', { order })
export const askWho = (call: Call, caseId: string, because = 'court_order') =>
  send<{ people: { as: string; name: string }[] }>(call, 'askWhoItIs', { caseId, because })
export const seeRecords = (call: Call) => send<List<AdminRecord>>(call, 'seeRecords', {})

/** Everything somebody can come across without knowing an id. */
export async function allTheyFind(call: Call, circle: Home): Promise<unknown[]> {
  const inCircle = { circleId: circle.id }
  return [
    must(await atHome(call)),
    must(await seeProfile(call)),
    must(await seeTimeline(call)),
    must(await seeCircleTimeline(call, circle)),
    must(await seePosts(call)),
    must(await seeLetters(call)),
    must(await seeEnvelopes(call)),
    must(await seeCircleMemories(call, circle)),
    must(await call('seeCircle', inCircle)),
    must(await call('seeThreads', inCircle)),
    must(await call('ourWords', inCircle)),
    must(await call('seeVoices', inCircle)),
    must(await call('seeReadings', inCircle)),
  ]
}
const LINKS = new Set(['url', 'expiresAt'])
/** The same as a text to compare. Links are new each time somebody looks. */
export const found = async (call: Call, circle: Home) =>
  JSON.stringify(await allTheyFind(call, circle), (key, value: unknown) => (LINKS.has(key) ? undefined : value))

export interface SafeFamily {
  world: World
  arjun: Someone
  meera: Someone
  appa: Someone
  circle: Circle
}

/** Three relatives with accounts, all in one circle that Arjun runs. */
/** `settings` begin the day after everybody is there, so that nothing was spent on them yet. */
export async function safeFamily(settings?: WorldOptions): Promise<SafeFamily> {
  const world = await createWorld()
  const arjun = await newPerson(world, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const meera = await relativeIn(world, circle, 'Meera')
  const appa = await relativeIn(world, circle, 'Raman')
  await world.settle()
  if (settings) {
    await daysPass(world, 1)
    world.change(settings)
  }
  world.safety.asked = []
  return { world, arjun, meera, appa, circle }
}

/** Holds the first look back until a test lets go. */
export function holdBack({ world }: Pick<SafeFamily, 'world'>): () => void {
  let letGo: (() => void) | undefined
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  world.safety.before = () => held
  world.change({ safetyWaitMs: 20 })
  return () => {
    letGo?.()
    world.change({ safetyWaitMs: 60_000 })
    world.safety.before = () => Promise.resolve()
  }
}

/** One way to put words or a file before somebody else. `thing` is what its author disputes, or its reader reports. */
export interface Way {
  share: (family: SafeFamily, content: string) => Promise<SafetyThing>
  /** By Arjun and seen by Meera, but for a reply. */
  author?: 'arjun' | 'meera'
}
const asks = async ({ arjun, meera, circle }: SafeFamily, text: string) =>
  must(
    await arjun.call('ask', {
      circleId: circle.id,
      tellerId: meera.id,
      question: { kind: 'text', text },
      withoutJoining: false,
    }),
  ).thread

export const WORDS: Record<string, Way> = {
  'a post': {
    share: async ({ arjun, circle }, text) => ({ kind: 'post', id: await writes(arjun.call, text, [circle]) }),
  },
  'a post that was private': {
    share: async ({ arjun, circle }, text) => {
      const id = await writes(arjun.call, text)
      must(await arjun.call('sharePost', { postId: id, circleId: circle.id }))
      return { kind: 'post', id }
    },
  },
  'a letter to one': {
    share: async ({ arjun, meera, circle }, text) => {
      const letter = { circleId: circle.id, to: { personId: meera.id }, text, mediaIds: [], sendAs: 'now' }
      return { kind: 'letter', id: must(await send<{ id: string }>(arjun.call, 'sendLetter', letter)).id }
    },
  },
  'a letter to all': {
    share: async ({ arjun, circle }, text) => {
      const letter = { circleId: circle.id, to: 'everyone', text, mediaIds: [], sendAs: 'now' }
      return { kind: 'letter', id: must(await send<{ id: string }>(arjun.call, 'sendLetter', letter)).id }
    },
  },
  'a question': {
    share: async (family, text) => {
      const { id } = await asks(family, text)
      const { turns } = must(await family.arjun.call('seeThread', { threadId: id }))
      return { kind: 'turn', id: turns[0]?.id ?? '' }
    },
  },
  'the title of a memory': {
    share: async ({ arjun, circle }, title) => {
      const memory = { title, text: null, happened: null, things: [], circleIds: [circle.id] }
      return { kind: 'memory', id: must(await send<{ id: string }>(arjun.call, 'createMemory', memory)).id }
    },
  },
  'the words of a memory': {
    share: async ({ arjun, circle }, text) => {
      const memory = { title: 'The beach', text, happened: null, things: [], circleIds: [circle.id] }
      return { kind: 'memory', id: must(await send<{ id: string }>(arjun.call, 'createMemory', memory)).id }
    },
  },
  'a new name': {
    share: async ({ arjun }, name) => {
      must(await updateProfile(arjun.call, { name, language: 'en-IN', city: null, timeZone: null }))
      return { kind: 'person', id: arjun.id }
    },
  },
  'a new name for the circle': {
    share: async ({ arjun, circle }, name) => {
      must(await arjun.call('renameCircle', { circleId: circle.id, name }))
      return { kind: 'circle', id: circle.id }
    },
  },
}

export const postOf = (id: string): SafetyThing => ({ kind: 'post', id })
export const picturePost = async (family: SafeFamily, seen: string, by: Someone = family.arjun) => {
  const mediaId = await sends(family.world, by.call, badPicture(seen), { contentType: 'image/jpeg' })
  return { mediaId, postId: await writes(by.call, 'Look at this', [family.circle], { mediaIds: [mediaId] }) }
}

export const WAR = `The jackfruit war ${DOUBTFUL}`

export async function heldPost({ world, arjun, circle }: SafeFamily, text = WAR): Promise<string> {
  const id = await writes(arjun.call, text, [circle])
  await world.settle()
  return id
}
export async function disputedPost(family: SafeFamily): Promise<string> {
  const id = await heldPost(family)
  must(await dispute(family.arjun.call, postOf(id)))
  await family.world.settle()
  return id
}
export async function twoAdmins(world: World): Promise<{ first: Someone; second: Someone }> {
  const first = await newPerson(world, 'Lakshmi')
  const second = await newPerson(world, 'Kamala')
  world.change({ admins: [first.id, second.id] })
  for (const { call } of [first, second]) must(await startAdmin(call))
  return { first, second }
}

/** An account that the settings name, already in. */
export async function admin(world: World, name = 'Lakshmi'): Promise<Someone> {
  const someone = await newPerson(world, name)
  world.change({ admins: [someone.id] })
  must(await startAdmin(someone.call))
  return someone
}

export const casesOf = async (call: Call) => must(await seeCases(call)).items
export async function onlyCase(call: Call): Promise<AdminCase> {
  const [only, ...others] = await casesOf(call)
  if (!only || others.length > 0) throw new Error('Expected one case')
  return only
}
