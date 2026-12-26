import type { Letter, LetterId, Member, Memory, MemoryId, Post, PostId, Profile } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { createPage } from './page'
import type { PageFlow } from './page'
import { together } from './together'

/** What has a page of its own. A question or story has `useListen`. */
export type Which = { kind: 'post'; id: PostId } | { kind: 'letter'; id: LetterId } | { kind: 'memory'; id: MemoryId }
export type Thing =
  { kind: 'post'; post: Post } | { kind: 'letter'; letter: Letter } | { kind: 'memory'; memory: Memory }

export interface ThingPage {
  me: Profile
  /** Of all their circles, for `nameIn`. */
  members: Member[]
  thing: Thing
}

async function load(call: Call, which: Which): Promise<Result<Thing>> {
  switch (which.kind) {
    case 'post': {
      const post = await call('seePost', { postId: which.id })
      return post.ok ? { ok: true, data: { kind: 'post', post: post.data } } : post
    }
    case 'letter': {
      const letter = await call('seeLetter', { letterId: which.id })
      return letter.ok ? { ok: true, data: { kind: 'letter', letter: letter.data } } : letter
    }
    case 'memory': {
      const memory = await call('seeMemory', { memoryId: which.id })
      return memory.ok ? { ok: true, data: { kind: 'memory', memory: memory.data } } : memory
    }
  }
}

export function createThing(call: Call, which: Which, everyMs?: number): PageFlow<ThingPage> {
  return createPage(async () => {
    const all = await together(call('seeProfile', {}), call('seeCircles', {}), load(call, which))
    if (!all.ok) return all
    const [me, circles, thing] = all.data
    return { ok: true, data: { me, members: circles.items.flatMap(({ members }) => members), thing } }
  }, everyMs)
}
