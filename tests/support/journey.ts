import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import type { Someone } from './circles'
import { catchUp, showsPage, speaks, SPOKEN, startDraft, WRITTEN } from './letter-drafts'
import type { DraftWorld } from './letter-drafts'
import { jpeg } from './made/jpeg'
import { webm } from './made/webm'
import { seeMedia, sends } from './media'
import { must } from './people'
import { createPost, everyPage, seeChildPosts, seeCircleTimeline, seePost, seePosts, seeTimeline } from './timelines'
import type { Entry, Page, Paging, Post } from './timelines'

interface Made {
  text: string | null
  mediaIds: string[]
  draftId?: string
}
const typed = (text: string) => () => Promise.resolve({ text, mediaIds: [] })
const drafted = async (world: DraftWorld, call: Call, mediaId: string, text: string): Promise<Made> => {
  const { id: draftId } = must(await startDraft(call, [mediaId]))
  await catchUp(world, 3)
  return { text, mediaIds: [mediaId], draftId }
}

/** Everything somebody can post. */
export const KINDS: Record<string, (world: DraftWorld, call: Call) => Promise<Made>> = {
  'typed text': typed('Rain at last'),
  'a voice': async (world, call) => ({ text: null, mediaIds: [await speaks(world, call)] }),
  'a video': async (world, call) => {
    const film = { kind: 'video', contentType: 'video/webm' }
    return { text: null, mediaIds: [await sends(world, call, webm(), film)] }
  },
  'a picture': async (world, call) => {
    return { text: null, mediaIds: [await sends(world, call, jpeg(), { contentType: 'image/jpeg' })] }
  },
  'a photographed page': async (world, call) => ({ text: null, mediaIds: [await showsPage(world, call)] }),
  'a spoken draft': async (world, call) => drafted(world, call, await speaks(world, call), SPOKEN),
  'a handwritten draft': async (world, call) => drafted(world, call, await showsPage(world, call), WRITTEN),
}

export interface Case {
  /** Such as "a voice, for the child, in the family". */
  name: string
  kind: string
  isForChild: boolean
  /** Null is private. */
  circle: string | null
}
export const casesIn = (circles: string[]): Case[] =>
  Object.keys(KINDS).flatMap((kind) =>
    [false, true].flatMap((isForChild) =>
      [null, ...circles].map((circle) => ({
        name: `${kind}, for ${isForChild ? 'the child' : 'herself'}, ${circle === null ? 'private' : `in ${circle}`}`,
        kind,
        isForChild,
        circle,
      })),
    ),
  )

export interface Posted extends Case {
  id: string
  mediaIds: string[]
}
export async function posts(
  world: DraftWorld,
  author: Someone,
  one: Case,
  { circles, childId }: { circles: Record<string, Circle>; childId: string },
): Promise<Posted> {
  const made = (await KINDS[one.kind]?.(world, author.call)) ?? { text: one.kind, mediaIds: [] }
  const circleIds = one.circle === null ? [] : [circles[one.circle]?.id]
  const { id } = must(
    await createPost(author.call, { ...made, circleIds, ...(one.isForChild && { forChildId: childId }) }),
  )
  return { ...one, id, mediaIds: made.mediaIds }
}

/** Where somebody finds each post, by its name. What they find nowhere isn't there at all. */
export type Finds = Record<string, string[]>

const all = async (see: (paging: Paging) => ReturnType<typeof seeTimeline>): Promise<Page['items']> =>
  (await everyPage(see, { limit: 50 })).flatMap(({ items }) => items)
const inLists = (see: (call: Call, paging: Paging) => ReturnType<typeof seePosts>, call: Call) =>
  all((paging) => see(call, paging) as never) as unknown as Promise<Post[]>

/** Looks everywhere, asks for every post by itself, and opens every file. */
export async function findsAll(
  world: DraftWorld,
  call: Call,
  { posted, circles, childId }: { posted: Posted[]; circles: Record<string, Circle>; childId: string },
): Promise<Finds> {
  const nameOf = new Map(posted.map(({ id, name }) => [id, name]))
  const finds: Finds = {}
  const found = (id: string, where: string) => {
    const name = nameOf.get(id) ?? 'something else'
    ;(finds[name] ??= []).push(where)
  }
  const says = ({ forChild }: Post, where: string) => {
    if (!forChild) return where
    return `${where}, for ${forChild.name}${forChild.childId === undefined ? '' : ' (and who that is)'}`
  }
  const onTimeline = (items: Entry[], where: string) => {
    for (const { post } of items) if (post) found(post.id, says(post, where))
  }
  if (!(await seeTimeline(call)).ok) return askEach()
  onTimeline(await all((paging) => seeTimeline(call, paging)), 'own timeline')
  for (const [name, circle] of Object.entries(circles)) {
    if (!(await seeCircleTimeline(call, circle)).ok) continue
    onTimeline(await all((paging) => seeCircleTimeline(call, circle, paging)), `timeline of ${name}`)
  }
  for (const { id } of await inLists(seePosts, call)) found(id, 'own posts')
  if ((await seeChildPosts(call, childId)).ok) {
    const forThem = await inLists((on, paging) => seeChildPosts(on, childId, paging), call)
    for (const { id } of forThem) found(id, 'posts for the child')
  }
  return askEach()

  async function askEach(): Promise<Finds> {
    for (const { id, mediaIds } of posted) {
      const post = await seePost(call, id)
      if (post.ok) found(id, says(post.data, 'by itself'))
      for (const mediaId of mediaIds) {
        const seen = await seeMedia(call, mediaId)
        if (seen.ok && (await world.files.open(seen.data.url ?? '')) !== null) found(id, 'its file')
      }
    }
    return finds
  }
}
