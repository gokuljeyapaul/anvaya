import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { Letter } from './letters'
import type { Media } from './media'
import { markIn } from './timelines'
import type { Entry, Happened, Page, Paging, Post, Sharing } from './timelines'

/** Something to put in a memory. `media` is the owner's own file, which then belongs to the memory. */
export interface Put {
  kind: 'post' | 'turn' | 'letter' | 'media'
  id: string
}
/** The same as when it is opened by itself. All but one of the last four are null. */
export interface Thing extends Put {
  post: Post | null
  turn: { threadId: string; turnId: string } | null
  letter: Letter | null
  media: Media | null
}
/** What lists and timelines show. */
export interface MemoryCard {
  id: string
  owner: { personId: string; name: string }
  title: string
  text: string | null
  happened: Happened | null
  /** Null for everyone but its owner, like `createdAt`. */
  circles: string[] | null
  createdAt: string | null
  waits?: { circleId: string; opensAt: string }[]
}
export interface Memory extends MemoryCard {
  /** Only what the person looking could open by itself, or what the owner put straight into it. */
  things: Thing[]
  /** The owner can see something here that the person looking can't. Never says what, or how much. */
  someForOthers: boolean
  /** What `changeMemory` has to be given back. Null for everyone but its owner, like `createdAt`. */
  changedAt: string | null
}
export interface MemoryPage {
  items: MemoryCard[]
  next: string | null
}
export type MemoryEntry = Entry & { memory: MemoryCard | null }
type Home = Pick<Circle, 'id'>

const EMPTY = { text: null, happened: null, things: [] }
export const createMemory = (call: Call, memory: object) =>
  send<Memory>(call, 'createMemory', { ...EMPTY, circleIds: [], ...memory })
/** Everything at once: what is left out here is taken out of the memory. */
export async function changeMemory(call: Call, memoryId: string, memory: object) {
  const seen = await seeMemory(call, memoryId)
  // Somebody who can't see it, or isn't told when it was changed, makes something up.
  const changedAt = (seen.ok ? seen.data.changedAt : null) ?? new Date().toISOString()
  return send<Memory>(call, 'changeMemory', { memoryId, ...EMPTY, changedAt, ...memory })
}
export const seeMemory = (call: Call, memoryId: string) => send<Memory>(call, 'seeMemory', { memoryId })
export const deleteMemory = (call: Call, memoryId: string) => send<object>(call, 'deleteMemory', { memoryId })
export const seeMemorySharing = (call: Call, memoryId: string, { id }: Home) =>
  send<Sharing>(call, 'seeMemorySharing', { memoryId, circleId: id })
/** Looks first at who will see it, as every screen does. */
export async function shareMemory(call: Call, memoryId: string, circle: Home) {
  return shareMemoryWith(call, memoryId, circle, markIn(await seeMemorySharing(call, memoryId, circle)))
}
export const shareMemoryWith = (call: Call, memoryId: string, { id }: Home, mark: string) =>
  send<object>(call, 'shareMemory', { memoryId, circleId: id, mark })
export const unshareMemory = (call: Call, memoryId: string, { id }: Home) =>
  send<object>(call, 'unshareMemory', { memoryId, circleId: id })
/** Their own, newest first. */
export const seeMemories = (call: Call, which: Paging & { private?: boolean } = {}) =>
  send<MemoryPage>(call, 'seeMemories', { ...which })
/** Those shared with a circle, the last one shared first. */
export const seeCircleMemories = (call: Call, { id }: Home, paging: Paging = {}) =>
  send<MemoryPage>(call, 'seeCircleMemories', { circleId: id, ...paging })

export const put = (kind: Put['kind'], id: string): Put => ({ kind, id })
export const putsIn = ({ things }: Memory) => things.map(({ kind, id }) => ({ kind, id }))
export const titles = ({ items }: MemoryPage) => items.map(({ title }) => title)
export const memoriesOf = ({ items }: Page) => (items as MemoryEntry[]).filter(({ kind }) => kind === 'memory')
