import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { membersOf, send } from './circles'

type Home = Pick<Circle, 'id'>
export interface Tag {
  id: string
  words?: string
  of?: { kind: 'member' | 'child'; id: string; name: string | null } | null
  what?: string
}
export interface MyTag {
  me: string
  tag: Tag | null
  suggested: Tag | null
}
export const childs = (id: string, what = 'dad') => ({ of: { kind: 'child', id }, what })
export const members = (id: string, what: string) => ({ of: { kind: 'member', id }, what })

export const seeMyTag = (call: Call, { id }: Home) => send<MyTag>(call, 'seeMyTag', { circleId: id })
export const setMyTag = (call: Call, { id }: Home, tag: object) => send<MyTag>(call, 'setMyTag', { circleId: id, tag })
export const removeMyTag = (call: Call, { id }: Home) => send<object>(call, 'removeMyTag', { circleId: id })
export const takeOutTag = (call: Call, { id }: Home, personId: string) =>
  send<object>(call, 'takeOutTag', { circleId: id, personId })

/** What this person sees beside somebody in a circle: "Chotu", or "Meera’s dad". Null when there is nothing. */
export async function tagSeen(call: Call, circle: Home, personId: string): Promise<string | null> {
  const them = (await membersOf(call, circle)).find(({ id }) => id === personId) as { tag?: Tag | null } | undefined
  return inWords(them?.tag)
}
export function inWords(tag: Tag | null | undefined): string | null {
  if (!tag) return null
  if (tag.words !== undefined) return tag.words
  return tag.of ? `${tag.of.name ?? '?'}’s ${tag.what ?? ''}` : (tag.what ?? '')
}

/** With whatever else, instead of a name. */
export const inviteAs = (call: Call, { id }: Home, name: string, tag: object) =>
  send<{ linkUrl: string | null }>(call, 'invite', {
    circleId: id,
    email: `${name.toLowerCase()}@example.com`,
    who: { kind: 'new', name, callName: name, language: 'ta-IN', tag },
  })
