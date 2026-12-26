import type { ChildId, Circle, CircleId, Member, MemberTag, PersonId } from '@anvaya/shared'
import { NewTag } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import { createPage, troubleWith } from './page'
import type { KeptPage, PageState, PageTrouble, Refused } from './page'
import { together } from './together'

/** `words`: none, more than 40 letters, or a link. */
export type TagTrouble = 'words' | 'without_children' | 'child_not_allowed' | PageTrouble

interface Did {
  doing: 'nothing' | 'working' | 'saved'
  trouble: TagTrouble | null
}
/** A child that a tag can name. */
export interface NamedChild {
  id: ChildId
  name: string
  isMine: boolean
  /** While it is false, a tag can't name them. For one of theirs, offer `allowChild` first. */
  isKnownHere: boolean
}
export interface MyTagPage extends Did {
  circle: Circle
  /** Which member they are, for what stands beside their own name. */
  me: PersonId
  tag: MemberTag | null
  /** By whoever invited them. Only they see it, and only `agree` makes it theirs. */
  suggested: MemberTag | null
  /** Whom else a tag can name. */
  others: Member[]
  children: NamedChild[]
}

export interface MyTagFlow extends KeptPage<MyTagPage> {
  /** Yes to what was suggested. */
  agree: () => Promise<boolean>
  /** Everybody in this circle reads it, and nobody in another one. */
  say: (tag: NewTag) => Promise<boolean>
  /**
   * Their yes to this circle for a child of theirs. Say before that everybody there will read the nickname. False while
   * the other parent hasn't said yes.
   */
  allowChild: (childId: ChildId) => Promise<boolean>
  /** Also the no to a suggestion. */
  remove: () => Promise<boolean>
}

const TROUBLE: Partial<Record<Refused, TagTrouble>> = {
  circle_without_children: 'without_children',
  child_not_allowed_here: 'child_not_allowed',
}

/** Without the names, which belong to whom it is about. */
function asSaid(tag: MemberTag): NewTag {
  if ('words' in tag) return { words: tag.words }
  if (tag.of?.kind === 'member') return { of: { kind: 'member', id: tag.of.id }, what: tag.what }
  return { of: tag.of && { kind: 'child', id: tag.of.id }, what: tag.what }
}

/** Who they are in one circle. */
export function createMyTag(call: Call, circleId: CircleId): MyTagFlow {
  const did = hold<Did>({ doing: 'nothing', trouble: null })
  const page = createPage(async () => {
    const all = await together(
      ...[call('seeCircle', { circleId }), call('seeMyTag', { circleId })],
      ...[call('seeChildren', {}), call('seeCircleChildren', { circleId })],
    )
    if (!all.ok) return all
    const [circle, { me, tag, suggested }, { items: mine }, { items: here }] = all.data
    const children = circle.withoutChildren ? [] : childrenToName(mine, here)
    return { ok: true, data: { circle, me, tag, suggested, others: othersIn(circle, me), children } }
  })
  const state = madeOf([page, did], (): PageState<MyTagPage> => {
    const seen = page.now()
    return seen.show === 'ready' ? { show: 'ready', data: { ...seen.data, ...did.now() } } : seen
  })

  async function does(ask: () => Promise<Result<unknown>>): Promise<boolean> {
    if (did.now().doing === 'working') return false
    did.set({ doing: 'working', trouble: null })
    const done = await ask()
    if (done.ok) await page.open()
    const trouble = done.ok ? null : (TROUBLE[done.error] ?? troubleWith(done.error))
    did.set({ doing: done.ok ? 'saved' : 'nothing', trouble })
    return done.ok
  }

  const keep = (tag: NewTag) => does(() => call('setMyTag', { circleId, tag }))
  async function say(typed: NewTag): Promise<boolean> {
    const tag = NewTag.safeParse(typed)
    if (tag.success) return keep(tag.data)
    did.set({ doing: 'nothing', trouble: 'words' })
    return false
  }

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    kept: page.kept,
    say,
    async agree() {
      const seen = page.now()
      const suggested = seen.show === 'ready' ? seen.data.suggested : null
      return suggested ? keep(asSaid(suggested)) : false
    },
    async allowChild(childId) {
      if (!(await does(() => call('allowChild', { childId, circleId })))) return false
      const seen = page.now()
      const isKnown = seen.show === 'ready' && seen.data.children.some((one) => one.id === childId && one.isKnownHere)
      did.set({ doing: 'nothing', trouble: isKnown ? null : 'child_not_allowed' })
      return isKnown
    },
    remove: () => does(() => call('removeMyTag', { circleId })),
  }
}

const othersIn = ({ members }: Circle, me: PersonId) => members.filter(({ id }) => id !== me)

function childrenToName(mine: { id: ChildId; name: string }[], here: { id: ChildId; name: string }[]): NamedChild[] {
  const known = new Set(here.map(({ id }) => id))
  const own = new Set(mine.map(({ id }) => id))
  return [
    ...mine.map(({ id, name }) => ({ id, name, isMine: true, isKnownHere: known.has(id) })),
    ...here.filter(({ id }) => !own.has(id)).map(({ id, name }) => ({ id, name, isMine: false, isKnownHere: true })),
  ]
}
