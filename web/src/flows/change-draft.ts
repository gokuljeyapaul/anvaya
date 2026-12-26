import type { ChildId, Happened, PersonId, Post, RequestInput } from '@anvaya/shared'
import { hold } from './held'
import type { Flow } from './held'
import type { ThingPage } from './thing'

/** What they are changing a post of theirs to. As they typed it. */
export interface ChangeDraft {
  text: string
  happened: Happened | null
  forChildId: ChildId | null
}

type Seen = Pick<ThingPage, 'me' | 'thing'> | null

interface ChangeDrafts extends Pick<Flow<unknown>, 'watch'> {
  /** Null for everybody but whoever typed it. */
  of: (seen: Seen) => ChangeDraft | null
  begin: (seen: Seen) => void
  write: (part: Partial<ChangeDraft>) => void
  forget: () => void
  /** What to send, and what to call once it has arrived. For whom it is, is left out when it stays as it was. */
  toSend: (seen: Seen) => { what: Omit<RequestInput<'changePost'>, 'postId'>; arrived: () => void } | null
}

const childOf = ({ forChild }: Pick<Post, 'forChild'>) => forChild?.childId ?? null

/** Outside of the page, which goes when they are signed out, or while nobody can be reached. */
export function createChangeDrafts(): ChangeDrafts {
  const held = hold<{ by: PersonId; wasFor: ChildId | null; draft: ChangeDraft } | null>(null)

  function mine(seen: Seen) {
    const now = held.now()
    return seen !== null && now?.by === seen.me.id ? now : null
  }

  /** They may have typed on meanwhile. Then that stays, for the next time. */
  function arrived(draft: ChangeDraft): void {
    const now = held.now()
    if (now) held.set(now.draft === draft ? null : { ...now, wasFor: draft.forChildId })
  }

  return {
    watch: held.watch,
    of: (seen) => mine(seen)?.draft ?? null,
    begin(seen) {
      if (seen?.thing.kind !== 'post' || seen.thing.post.author.personId !== seen.me.id) return
      const { post } = seen.thing
      const draft = { text: post.text ?? '', happened: post.happened, forChildId: childOf(post) }
      held.set({ by: seen.me.id, wasFor: draft.forChildId, draft })
    },
    write(part) {
      const now = held.now()
      if (now) held.set({ ...now, draft: { ...now.draft, ...part } })
    },
    forget() {
      held.set(null)
    },
    toSend(seen) {
      const now = mine(seen)
      if (!now) return null
      const { draft, wasFor } = now
      const { text, happened, forChildId } = draft
      return {
        what: { text: text.trim() || null, happened, ...(forChildId !== wasFor && { forChildId }) },
        arrived() {
          arrived(draft)
        },
      }
    },
  }
}
