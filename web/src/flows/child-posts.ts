import type { ChildId, Post } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold, madeOf } from './held'
import { createPage } from './page'
import type { PageFlow, PageState } from './page'

export interface ChildPosts {
  /** Their own posts for this child, the private ones too. The last one written first. */
  posts: Post[]
  more: 'none' | 'there' | 'loading' | 'failed'
}
export interface ChildPostsFlow extends PageFlow<ChildPosts> {
  /** What came before. Also to try again. */
  more: () => Promise<void>
}

export function createChildPosts(call: Call, childId: ChildId): ChildPostsFlow {
  const older = hold<{ posts: Post[]; next: string | null; is: 'idle' | 'loading' | 'failed' }>({
    ...{ posts: [], next: null, is: 'idle' },
  })
  const page = createPage(async () => {
    const seen = await call('seeChildPosts', { childId })
    if (seen.ok) older.set({ posts: [], next: seen.data.next, is: 'idle' })
    return seen
  })
  const now = (): PageState<ChildPosts> => {
    const seen = page.now()
    if (seen.show !== 'ready') return seen
    const { posts, next, is } = older.now()
    const more = is === 'idle' ? (next === null ? 'none' : 'there') : is
    return { show: 'ready', data: { posts: [...seen.data.items, ...posts], more } }
  }
  const state = madeOf([page, older], now)
  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    async more() {
      const { next, is } = older.now()
      const seen = now()
      if (next === null || is === 'loading' || seen.show !== 'ready') return
      older.set({ ...older.now(), is: 'loading' })
      const came = await call('seeChildPosts', { childId, before: next })
      const before = older.now()
      // The first page may have come anew meanwhile.
      if (before.next !== next) return
      if (!came.ok) {
        older.set({ ...before, is: 'failed' })
        return
      }
      const known = new Set(seen.data.posts.map(({ id }) => id))
      const others = came.data.items.filter(({ id }) => !known.has(id))
      older.set({ posts: [...before.posts, ...others], next: came.data.next, is: 'idle' })
    },
  }
}
