import type { DatabasePort } from '../../integrations/ports'
import { createChildCircles } from './circles'
import { createParents } from './parents'
import { createChildProfiles } from './profiles'
import { createShelf } from './shelf'
import type { ShelfNeeds } from './shelf'
import { createReadForChild } from './stories'
import type { ChildStoriesNeeds } from './stories'
import { createChildView } from './view'
import type { ViewNeeds } from './view'
import { createChildPhones } from './view-time'

export { endAllIn } from './ending'
export { endViewsOf, VIEW_IS_OVER } from './view-time'
export { forgetChildrenIn, forgetChildrenOf, forgetEveryChildOf, takeChildrenAlong } from './forgetting'

export type ChildrenNeeds = ChildStoriesNeeds &
  Pick<ShelfNeeds, 'jobs' | 'stories' | 'linkSecret'> &
  Pick<ViewNeeds, 'waysIn'> & { db: DatabasePort; now: () => Date }

/** What an adult keeps for their own child, and what the child gets. Owns: child, guardian, child_circle, child_shelf,
 * child_view. */
export function createChildren(needs: ChildrenNeeds) {
  return {
    profiles: createChildProfiles(needs.db),
    circles: createChildCircles(needs.db, needs.now),
    parents: createParents(needs.db, needs.now),
    shelf: createShelf({ ...needs, read: createReadForChild(needs) }),
    view: createChildView(needs),
    phones: createChildPhones(needs.db),
  }
}

export type Children = ReturnType<typeof createChildren>
