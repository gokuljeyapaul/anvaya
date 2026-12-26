import type { ChildId, Post } from '@anvaya/shared'
import type { Call } from '../api/client'
import { madeOf } from './held'
import type { Kept } from './looking'
import { createOlder } from './older'
import type { More } from './older'
import { createPage } from './page'
import type { PageFlow, PageState } from './page'

export interface ChildPosts {
  /** Their own posts for this child, the private ones too. The last one written first. */
  posts: Post[]
  more: More
}
export interface ChildPostsFlow extends PageFlow<ChildPosts> {
  /** What came before. Also to try again. */
  more: () => Promise<void>
  /** Only what was taken back. These are their own, so nothing is covered when nobody is reached. */
  kept: Pick<Kept, 'look'>
}

export function createChildPosts(call: Call, childId: ChildId): ChildPostsFlow {
  const older = createOlder(
    (before) => call('seeChildPosts', { childId, before }),
    // They stay where they were written.
    ({ id }) => id,
  )
  const page = createPage(async (mayStay) => {
    const begin = older.begin()
    const seen = await call('seeChildPosts', { childId })
    if (seen.ok) await begin(seen.data, mayStay)
    return seen
  })
  const state = madeOf([page, older], (): PageState<ChildPosts> => {
    const now = page.now()
    if (now.show !== 'ready') return now
    const { items: posts, more } = older.now()
    return { show: 'ready', data: { posts, more } }
  })
  return {
    ...{ now: state.now, watch: state.watch, open: page.open, close: page.close, more: older.more },
    kept: { look: page.kept.look },
  }
}
