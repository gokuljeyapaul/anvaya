import { z } from 'zod'
import { AgeBand, Child, ChildStory, ChildStoryCard, OnShelf, StoryTitle } from '../child'
import { endpoints } from '../endpoint'
import { ChildId, CircleId, TurnId } from '../ids'
import { Name } from '../models'
import { childView, Done, member, none, signedIn } from './parts'
import { Asked, Proven } from './passkeys'

const About = z.object({ name: Name, ageBand: AgeBand })
const OneChild = z.object({ childId: ChildId })
const OneStory = OneChild.extend({ turnId: TurnId })
const Titled = OneStory.extend({ title: StoryTitle })
const lookAfter = member('look_after', 'child')

/** A child's profile, their shelf, and a phone in their hand. */
export const children = endpoints({
  /** Only one's own, in every circle. */
  seeChildren: {
    method: 'GET',
    path: '/me/children',
    access: signedIn,
    input: none,
    output: z.object({ children: z.array(Child) }),
  },
  createChild: {
    method: 'POST',
    path: '/circles/:circleId/children',
    access: member('add_child', 'circle'),
    input: About.extend({ circleId: CircleId, iAmTheirGuardian: z.literal(true) }),
    output: Child,
  },
  updateChild: {
    method: 'PUT',
    path: '/children/:childId',
    access: lookAfter,
    input: OneChild.extend(About.shape),
    output: Child,
  },
  /** Everything kept for them goes too. */
  removeChild: { method: 'DELETE', path: '/children/:childId', access: lookAfter, input: OneChild, output: Done },

  /** Exactly what the child will get. */
  previewForChild: {
    method: 'GET',
    path: '/children/:childId/preview',
    access: lookAfter,
    input: Titled,
    /** The mark says what was seen, and only it puts the story on the shelf. */
    output: z.object({ story: ChildStory, mark: z.string() }),
  },
  seeShelf: {
    method: 'GET',
    path: '/children/:childId/shelf',
    access: lookAfter,
    input: OneChild,
    output: z.object({ stories: z.array(OnShelf) }),
  },
  putOnShelf: {
    method: 'PUT',
    path: '/children/:childId/shelf/:turnId',
    access: lookAfter,
    input: Titled.extend({ mark: z.string().min(1).max(200) }),
    output: Done,
  },
  takeOffShelf: {
    method: 'DELETE',
    path: '/children/:childId/shelf/:turnId',
    access: lookAfter,
    input: OneStory,
    output: Done,
  },

  /** From now on this phone can only do the four things below. */
  openChildView: {
    method: 'POST',
    path: '/children/:childId/view',
    access: lookAfter,
    input: OneChild,
    output: Done,
  },
  seeChildView: {
    method: 'GET',
    path: '/child-view',
    access: childView,
    input: none,
    output: z.object({ name: Name, stories: z.array(ChildStoryCard) }),
  },
  seeChildStory: {
    method: 'GET',
    path: '/child-view/stories/:turnId',
    access: childView,
    input: z.object({ turnId: TurnId }),
    output: ChildStory,
  },
  /** For an adult who leaves with a passkey. */
  startLeavingChildView: { method: 'POST', path: '/child-view/proof', access: childView, input: none, output: Asked },
  leaveChildView: { method: 'DELETE', path: '/child-view', access: childView, input: Proven, output: Done },
})
