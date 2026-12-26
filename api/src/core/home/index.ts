import type { CircleAtHome, CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { pinnedBy } from '../circles'
import type { Circles } from '../circles'
import { circlesWithNews } from '../stories'
import { circlesWithNewThings, lastArrivedIn } from '../timelines'

interface HomeNeeds {
  db: DatabasePort
  circles: Pick<Circles, 'of' | 'pin'>
  now: () => Date
}

/** What somebody comes back to. Owns nothing. */
export function createHome({ db, circles, now }: HomeNeeds) {
  return {
    /** Every circle of theirs, oldest first, with what is there for them. */
    async circles(viewer: PersonId): Promise<CircleAtHome[]> {
      const mine = await circles.of(viewer)
      const ids = mine.map(({ id }): CircleId => id)
      const [pinned, arrived, withNews, withThings] = await Promise.all([
        pinnedBy(db, viewer),
        lastArrivedIn(db, viewer, ids, now()),
        circlesWithNews(db, viewer),
        circlesWithNewThings(db, viewer, now()),
      ])
      return mine.map((circle) => ({
        ...circle,
        pinned: pinned.get(circle.id) ?? null,
        lastArrivedAt: arrived.get(circle.id) ?? null,
        hasNew: withNews.has(circle.id) || withThings.includes(circle.id),
      }))
    },
    pin: circles.pin,
  }
}

export type Home = ReturnType<typeof createHome>
