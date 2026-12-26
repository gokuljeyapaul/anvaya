import type { ChildHere, Circle, CircleId, PersonId, Profile } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { asList } from './looking'
import type { KeptList } from './looking'
import { arrivedAt, createOlder, timelineOf } from './older'
import type { TimelineShown } from './older'
import { createPage, troubleWith } from './page'
import type { PageState, PageTrouble } from './page'
import { together } from './together'

/** Whose tag they took off last, or tried to. At `not_found` it was gone already, or they may not any more. */
interface TagOff {
  personId: PersonId
  is: 'working' | 'done' | PageTrouble
}

/** The last to arrive comes first. */
export interface CirclePage extends TimelineShown {
  circle: Circle
  /** Those whose every parent has said yes. They aren't members: show them with their parents, as in "with Meera". */
  children: ChildHere[]
  tagOff: TagOff | null
}

export interface CircleFlow extends Flow<PageState<CirclePage>> {
  open: () => Promise<void>
  close: () => void
  more: () => Promise<void>
  /** For a core member: what somebody is called there goes for everybody, at once. Ask before. */
  takeOffTag: (personId: PersonId) => Promise<boolean>
  kept: KeptList
}

interface CircleNeeds {
  call: Call
  circleId: CircleId
  everyMs: number
}

export function createCircle({ call, circleId, everyMs }: CircleNeeds): CircleFlow {
  const older = createOlder((before) => call('seeCircleTimeline', { circleId, before }), arrivedAt)

  async function load(mayStay: () => boolean): Promise<Result<{ me: Profile; circle: Circle; children: ChildHere[] }>> {
    const coming = call('seeCircleChildren', { circleId })
    const begin = older.begin()
    const all = await together(
      ...[call('seeProfile', {}), call('seeCircle', { circleId }), call('seeCircleTimeline', { circleId })],
    )
    if (!all.ok) return all
    const [me, circle, first] = all.data
    await begin(first, mayStay)
    const children = await coming
    return { ok: true, data: { me, circle, children: children.ok ? children.data.items : [] } }
  }

  const page = createPage(load, everyMs)
  const tagOff = hold<TagOff | null>(null)
  const state = madeOf([page, older, tagOff], (): PageState<CirclePage> => {
    const now = page.now()
    return now.show === 'ready'
      ? { show: 'ready', data: { ...now.data, ...timelineOf(older), tagOff: tagOff.now() } }
      : now
  })

  async function takeOffTag(personId: PersonId): Promise<boolean> {
    if (tagOff.now()?.is === 'working') return false
    tagOff.set({ personId, is: 'working' })
    const done = await call('takeOutTag', { circleId, personId })
    const is = done.ok ? 'done' : troubleWith(done.error)
    if (is === 'done' || is === 'not_found') await page.open()
    tagOff.set({ personId, is })
    return done.ok
  }

  const { open, close } = page
  const kept = asList(page.kept)
  return { now: state.now, watch: state.watch, open, close, kept, more: older.more, takeOffTag }
}
