import type { DatabasePort } from '../../integrations/ports'
import { createChildProfiles } from './profiles'
import { createShelf } from './shelf'
import type { ShelfNeeds } from './shelf'
import { createReadForChild } from './stories'
import type { ChildStoriesNeeds } from './stories'
import { createChildView } from './view'
import type { ViewNeeds } from './view'

export { forgetChildrenOf, forgetEveryChildOf } from './forgetting'

export type ChildrenNeeds = ChildStoriesNeeds &
  Pick<ShelfNeeds, 'stories' | 'linkSecret'> &
  Pick<ViewNeeds, 'waysIn'> & { db: DatabasePort }

/** What an adult keeps for their own child, and what the child gets. Owns: child, child_shelf, child_view. */
export function createChildren(needs: ChildrenNeeds) {
  const shelf = createShelf({ ...needs, read: createReadForChild(needs) })
  return {
    profiles: createChildProfiles(needs.db),
    shelf,
    view: createChildView({ ...needs, openOnes: (childId) => shelf.openOnes(childId) }),
  }
}

export type Children = ReturnType<typeof createChildren>
