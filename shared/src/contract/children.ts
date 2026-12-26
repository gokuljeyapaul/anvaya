import { z } from 'zod'
import {
  AgeBand,
  Child,
  ChildPhones,
  ChildStory,
  ChildStoryCard,
  ChildView,
  OnShelf,
  StoryTitle,
  TimeLimit,
} from '../child'
import { endpoints } from '../endpoint'
import { ChildId, CircleId, TurnId } from '../ids'
import { NewName } from '../models'
import { Post } from '../timeline'
import { childView, Done, listOf, member, none, Paging, Proven, signedIn } from './parts'
import { Asked } from './passkeys'

const About = z.object({ name: NewName, ageBand: AgeBand })
const OneChild = z.object({ childId: ChildId })
const OneStory = OneChild.extend({ turnId: TurnId })
const Titled = OneStory.extend({ title: StoryTitle })
const lookAfter = member('look_after', 'child')

/** A child's profile, their shelf, and a phone in their hand. */
export const children = endpoints({
  /** Only one's own, in every circle. */
  seeChildren: {
    method: 'GET',
    path: '/children',
    summary: 'See the children you look after',
    tag: 'Children',
    statuses: [200],
    access: signedIn,
    input: none,
    output: listOf(Child),
  },
  createChild: {
    method: 'POST',
    path: '/children',
    summary: 'Make a profile for your own child',
    tag: 'Children',
    statuses: [201],
    made: { at: '/children/:childId', from: 'id' },
    access: member('add_child', 'circle'),
    input: About.extend({ circleId: CircleId, iAmTheirGuardian: z.literal(true) }),
    output: Child,
  },
  seeChild: {
    method: 'GET',
    path: '/children/:childId',
    summary: 'See the profile of a child you look after',
    tag: 'Children',
    statuses: [200],
    access: lookAfter,
    input: OneChild,
    output: Child,
  },
  updateChild: {
    method: 'PUT',
    path: '/children/:childId',
    summary: "Change a child's nickname or age group",
    tag: 'Children',
    statuses: [200],
    access: lookAfter,
    input: OneChild.extend(About.shape),
    output: Child,
  },
  /** Everything kept for them goes too. Refused while there is another parent. */
  removeChild: {
    method: 'DELETE',
    path: '/children/:childId',
    summary: "Remove a child's profile, and everything kept for them",
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: OneChild,
    output: Done,
  },

  /** The private ones too, the last one written first. */
  seeChildPosts: {
    method: 'GET',
    path: '/children/:childId/posts',
    summary: 'See the posts you made for a child',
    tag: 'Children',
    statuses: [200],
    access: lookAfter,
    input: Paging.extend(OneChild.shape),
    output: listOf(Post),
  },

  /** Exactly what the child will get. */
  previewForChild: {
    method: 'POST',
    path: '/children/:childId/previews',
    summary: 'See a story exactly as the child will get it',
    tag: 'Children',
    statuses: [201],
    access: lookAfter,
    input: Titled,
    /** The mark says what was seen, and only it puts the story on the shelf. */
    output: z.object({ story: ChildStory, mark: z.string() }),
  },
  seeShelf: {
    method: 'GET',
    path: '/children/:childId/stories',
    summary: 'See the stories you chose for a child',
    tag: 'Children',
    statuses: [200],
    access: lookAfter,
    input: OneChild,
    output: listOf(OnShelf),
  },
  putOnShelf: {
    method: 'PUT',
    path: '/children/:childId/stories/:turnId',
    summary: "Put a story you have just seen on a child's shelf",
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: Titled.extend({ mark: z.string().min(1).max(200) }),
    output: Done,
  },
  takeOffShelf: {
    method: 'DELETE',
    path: '/children/:childId/stories/:turnId',
    summary: "Take a story off a child's shelf",
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: OneStory,
    output: Done,
  },

  /** Which of one's own phones are in this child's view now. */
  seeChildPhones: {
    method: 'GET',
    path: '/children/:childId/sessions',
    summary: "See which of your phones are in a child's view, and what time limit you chose last",
    tag: 'Children',
    statuses: [200],
    access: lookAfter,
    input: OneChild,
    output: ChildPhones,
  },
  /** On all of them. They stay locked, until the password or passkey is given there. */
  endChildViews: {
    method: 'DELETE',
    path: '/children/:childId/sessions',
    summary: "End a child's view on all your phones, from another one",
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: OneChild,
    output: Done,
  },
  /**
   * From now on this phone can only do the five things below. Without a `timeLimit` there is none, and nothing is
   * remembered as the last choice.
   */
  openChildView: {
    method: 'POST',
    path: '/child-sessions',
    summary: 'Hand this phone to a child, who can then do nothing else with it',
    tag: 'Children',
    statuses: [201],
    made: { at: '/child-sessions/current' },
    access: lookAfter,
    input: OneChild.extend({ timeLimit: TimeLimit.optional() }),
    output: ChildView,
  },
  seeChildView: {
    method: 'GET',
    path: '/child-sessions/current',
    summary: 'See whose phone this is, while a child holds it',
    tag: 'Children',
    statuses: [200],
    access: childView,
    input: none,
    output: ChildView,
  },
  /** Without those that are closed, and the child isn't told that there are any. Empty once the time is over. */
  seeChildStories: {
    method: 'GET',
    path: '/child-sessions/current/stories',
    summary: "See the child's shelf, on the phone in their hand",
    tag: 'Children',
    statuses: [200],
    access: childView,
    input: none,
    output: listOf(ChildStoryCard),
  },
  seeChildStory: {
    method: 'GET',
    path: '/child-sessions/current/stories/:turnId',
    summary: "Get one story from the child's shelf, with its puppet show",
    tag: 'Children',
    statuses: [200],
    access: childView,
    input: z.object({ turnId: TurnId }),
    output: ChildStory,
  },
  /** For an adult who leaves with a passkey. */
  startLeavingChildView: {
    method: 'POST',
    path: '/child-sessions/current/closure/options',
    summary: "Get what a phone signs to leave the child's view",
    tag: 'Children',
    statuses: [200],
    access: childView,
    input: none,
    output: Asked,
  },
  leaveChildView: {
    method: 'POST',
    path: '/child-sessions/current/closure',
    summary: "Leave the child's view with the adult's password or passkey",
    tag: 'Children',
    statuses: [204],
    access: childView,
    input: Proven,
    output: Done,
  },
})
