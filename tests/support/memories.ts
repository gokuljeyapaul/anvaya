import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { Letter } from './letters'
import type { Media } from './media'
import type { Entry, Happened, Page, Paging, Post } from './timelines'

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
}
export interface Memory extends MemoryCard {
  /** Only what the person looking could open by itself, or what the owner put straight into it. */
  things: Thing[]
  /** The owner can see something here that the person looking can't. Never says what, or how much. */
  someForOthers: boolean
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
export const changeMemory = (call: Call, memoryId: string, memory: object) =>
  send<Memory>(call, 'changeMemory', { memoryId, ...EMPTY, ...memory })
export const seeMemory = (call: Call, memoryId: string) => send<Memory>(call, 'seeMemory', { memoryId })
export const deleteMemory = (call: Call, memoryId: string) => send<object>(call, 'deleteMemory', { memoryId })
export const shareMemory = (call: Call, memoryId: string, { id }: Home) =>
  send<object>(call, 'shareMemory', { memoryId, circleId: id })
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
