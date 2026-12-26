import type {
  ChildScene,
  ChildStory,
  ChildStoryCard,
  Input,
  OnShelf,
  Output,
  PersonId,
  Scene,
  TurnId,
} from '@anvaya/shared'
import { signedWith } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import type { Stories } from '../stories'
import type { GoodStory, ReadForChild, Shelf } from './stories'

export interface ShelfNeeds {
  db: DatabasePort
  read: ReadForChild
  stories: Pick<Stories, 'play'>
  jobs: Pick<Jobs, 'wordStartsOf'>
  linkSecret: string
}

type NoSound = 'still_working' | 'not_found'
type NotGood = 'not_found' | 'not_for_children'
type Titled = Pick<Input<'previewForChild'>, 'childId' | 'turnId' | 'title'>
interface Kept {
  turnId: TurnId
  title: string
  seen: string
}

/** What one of their adults looked at and put on their own shelf. Nothing gets here in any other way. */
export function createShelf({ db, read, stories, jobs, linkSecret }: ShelfNeeds) {
  const markOf = ({ childId, turnId, title }: Titled, { guardianId, seen }: GoodStory) =>
    signedWith(linkSecret, `child/${JSON.stringify([childId, guardianId, turnId, title, seen])}`)

  /** Apart from the fingerprint, so what was put on a shelf before there were times stays open. */
  async function withTimes(turnId: TurnId, scenes: Scene[]): Promise<ChildScene[]> {
    if (scenes.length === 0) return []
    const starts = await jobs.wordStartsOf(db, turnId)
    return scenes.map((scene) => {
      const startMs = starts[scene.fromWord]
      return startMs === undefined ? scene : { ...scene, startMs }
    })
  }

  async function withSound(
    { turnId, title }: Pick<Titled, 'turnId' | 'title'>,
    { guardianId, from, scenes }: GoodStory,
  ): Promise<ChildStory | NoSound> {
    const sound = await stories.play(guardianId, turnId)
    if (!sound) return 'not_found'
    if (sound === 'still_working') return sound
    return { turnId, title, from, scenes: await withTimes(turnId, scenes), ...sound }
  }

  /** Null for one that has changed since their adult saw it, or that a child may no longer hear. */
  async function openOne(whose: Shelf, { turnId, seen }: Kept): Promise<GoodStory | null> {
    const story = await read(whose, turnId)
    return typeof story !== 'string' && story.seen === seen ? story : null
  }

  const everythingOn = ({ childId, guardianId }: Shelf) =>
    db.query<Kept>(
      `select turn_id as "turnId", title, seen from child_shelf where child_id = $1 and put_by = $2
        order by added_at, turn_id`,
      [childId, guardianId],
    )

  return {
    async preview(guardianId: PersonId, input: Titled): Promise<Output<'previewForChild'> | NoSound | NotGood> {
      const good = await read({ childId: input.childId, guardianId }, input.turnId)
      if (typeof good === 'string') return good
      const story = await withSound(input, good)
      return typeof story === 'string' ? story : { story, mark: await markOf(input, good) }
    },

    /** What is kept is the fingerprint of what they saw, so a change at this very moment closes it again. */
    async put(guardianId: PersonId, { mark, ...input }: Input<'putOnShelf'>): Promise<'put' | 'look_again' | NotGood> {
      const good = await read({ childId: input.childId, guardianId }, input.turnId)
      if (typeof good === 'string') return good
      if (mark !== (await markOf(input, good))) return 'look_again'
      // It holds the story before the child, as when a circle closes, so the two can't wait for each other.
      const put = await db.query(
        `with told as (select id from turn where id = $2 for key share),
              theirs as (select child.id, told.id as turn_id from told join child on child.id = $1
                           join guardian on guardian.child_id = child.id and person_id = $5 and agreed_at is not null
                            for key share of child, guardian)
         insert into child_shelf (child_id, turn_id, title, seen, put_by) select id, turn_id, $3, $4, $5 from theirs
         on conflict (child_id, put_by, turn_id) do update set title = excluded.title, seen = excluded.seen
         returning 1`,
        [input.childId, input.turnId, input.title, good.seen, guardianId],
      )
      return put.length === 0 ? 'not_found' : 'put'
    },

    async takeOff(guardianId: PersonId, { childId, turnId }: Input<'takeOffShelf'>): Promise<void> {
      await db.query('delete from child_shelf where child_id = $1 and turn_id = $2 and put_by = $3', [
        childId,
        turnId,
        guardianId,
      ])
    },

    /** One that their adult can't hear any more isn't there, as if it had been deleted. */
    async see(whose: Shelf): Promise<OnShelf[]> {
      const all = await everythingOn(whose)
      const looked = await Promise.all(all.map(async (kept) => ({ kept, story: await read(whose, kept.turnId) })))
      return looked.flatMap(({ kept, story }) =>
        story === 'not_found' ? [] : [{ ...kept, isOpen: typeof story !== 'string' && story.seen === kept.seen }],
      )
    },

    /** For the child, who isn't told that anything is closed. */
    async openOnes(whose: Shelf): Promise<ChildStoryCard[]> {
      const all = await everythingOn(whose)
      const cards = await Promise.all(
        all.map(async ({ turnId, title, seen }) => {
          const story = await openOne(whose, { turnId, title, seen })
          return story && { turnId, title, from: story.from }
        }),
      )
      return cards.filter((card) => card !== null)
    },

    async open(whose: Shelf, turnId: TurnId): Promise<ChildStory | NoSound> {
      const kept = (await everythingOn(whose)).find((one) => one.turnId === turnId)
      const story = kept && (await openOne(whose, kept))
      return story ? withSound(kept, story) : 'not_found'
    },
  }
}
