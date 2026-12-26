import type { ChildCirclesTrouble, PlaceIs } from '../child-circles'
import type { TimeLimit } from '../hand-over'
import type { PageTrouble } from '../page'
import type { RequestTrouble } from '../parent-requests'
import { byPeople, say } from '../say'

const COMMON = {
  offline: 'No connection. Nothing has changed.',
  signed_out: 'You were signed out. Please load this page again.',
  not_found: "That isn't possible here any more.",
  failed: "That didn't work. Please try again in a moment.",
}

export const children = {
  children: {
    open: byPeople('Your children'),
    title: byPeople('Your children'),
    text: byPeople('Only you see this page.'),
    none: byPeople('You have added no child yet.'),
    add: byPeople('Add a child'),
    noHome: byPeople('Only somebody who runs a circle can add a child.'),
    nameHint: byPeople("What you call them at home. Please don't give their full name."),
    circles: byPeople('Who may see them?'),
    circlesHint: byPeople(
      'Everybody in a chosen circle will see the nickname. For things that only you should see, or only you and the other parent, make a small circle of your own. You can change this later.',
    ),
    circlesNone: byPeople('Only you see them for now.'),
    guardian: byPeople('I am the parent or guardian of this child.'),
    make: byPeople('Add this child'),
    remove: byPeople('Remove this child'),
    sure: byPeople({
      title: say('Remove {name}?'),
      goes: 'The nickname, the age and the stories you chose for them go for good.',
      stays: 'What you shared for them stays yours, without their nickname.',
      yes: 'Yes, remove',
      no: 'No, keep',
    }),
    removed: byPeople({
      title: say('{name} is removed'),
      text: 'The nickname, the age and the stories you chose for them are gone. What you shared for them stays yours, without their nickname.',
    }),
    isFor: byPeople('Is it for a child?'),
    reads: byPeople(
      say('Whoever gets it reads the nickname {name}. It waits ten minutes before it opens, and you can stop it.'),
    ),
    trouble: {
      guardian: byPeople('Say first that you are the parent or guardian.'),
      not_allowed_yet: byPeople('The page is there, but your yes to a circle did not arrive. Please say it again.'),
      not_only_parent: byPeople("Somebody else looks after this child too, so it can't be removed."),
      full: byPeople('You have added as many children as one can. Remove one first.'),
    },
  },
  circle: {
    children: byPeople('Children'),
  },
  shelf: {
    chooseOne: byPeople("Put it on a child's shelf"),
    exactly: byPeople(
      say('This is exactly what {name} gets. Please listen to all of it first. Then you can put it on the shelf.'),
    ),
    changed: byPeople(say('It has changed. {name} can only hear it once you have looked at it again.')),
    trouble: {
      not_for_children: byPeople(
        "This story can't go to a child. It has to be told aloud, you have to know the voice, and it has to be gentle.",
      ),
      look_again: byPeople('It has just changed. Please listen to it again.'),
    },
  },
  view: {
    before: {
      text: byPeople(
        say(
          '{name} sees only the shelf, and can do nothing else here. You need your password or passkey to come back.',
        ),
      ),
      howLong: byPeople({
        title: 'For how long?',
        limits: {
          '10_minutes': '10 minutes',
          '20_minutes': '20 minutes',
          '30_minutes': '30 minutes',
          no_limit: 'No limit',
        } satisfies Record<TimeLimit, string>,
        means:
          'After that nothing more opens, but a story that is playing may come to its end. For more time you need your password or passkey.',
      }),
    },
    trouble: {
      way_in_needed: byPeople(
        'You have no password and no passkey yet, so you could not come back. Please add one first.',
      ),
    },
  },
  /** For the child, when the time is over. Never say how long it was, why it ended, or how to get more. */
  night: byPeople({
    title: say('Good night, {name}'),
    text: 'The stories are sleeping now.',
    adult: 'For a grown-up',
  }),
  /** For a parent, on another phone than the one in the child's hand. */
  phones: byPeople({
    title: say('{name} has your phone now'),
    until: say('Until {time}'),
    noLimit: 'Without a time limit',
    end: 'End it now',
    means: 'If that phone has a connection, it says good night within about 10 seconds. It stops a story too.',
    ended: 'It has ended. That phone stays locked until you give your password or passkey there.',
    trouble: COMMON satisfies Record<PageTrouble, string>,
  }),
  /** For a parent, about each circle. It never says that the other one said no. */
  places: byPeople({
    title: say('Who may see {name}'),
    none: 'Nobody else for now.',
    is: {
      allowed: say('Everybody there sees the nickname {name}, and who the parents are.'),
      waits_for_me: say('{who} has said yes. People there see {name} once you say yes too.'),
      waits_for_other: say('You have said yes. It waits for a yes from {who}.'),
      out: say('Nobody there sees {name}.'),
      without_children: 'This is a circle without children.',
    } satisfies Record<PlaceIs, unknown>,
    notMine: 'You are not in this circle yourself.',
    allow: say('Yes, in {circle}'),
    means: 'After a yes, everybody there sees the nickname, and who the parents are.',
    /** While the other yes is missing: nobody sees the child there, so nothing has to be asked first. */
    takeBackYes: 'Take my yes back',
    keepOut: say('Stop showing in {circle}'),
    sure: {
      title: say('Stop showing {name} in {circle}?'),
      goes: say(
        "People there won't see the nickname any more, or what was posted for {name}. You keep what you posted, and can share it there again if you change your mind. Letters that have arrived and stories that were told stay, without the nickname.",
      ),
      yes: 'Yes, stop showing',
      no: 'No, keep showing',
    },
    trouble: {
      ...COMMON,
      without_children: 'That is a circle without children now.',
      parents_full: 'Two people look after this child already.',
      last_parent: 'Nobody else looks after this child. You can remove it instead.',
    } satisfies Record<ChildCirclesTrouble, string>,
  }),
  parents: byPeople({
    title: 'Who looks after them',
    alone: 'Only you. You can ask one more parent or guardian.',
    open: 'Ask somebody else',
    sure: {
      title: say('Ask {who} to look after {name} with you?'),
      asMuch: "They can then decide as much as you. Once they have said yes, you can't take that back.",
      circles: say('They also say yes or no to each circle. {name} is shown only where you both say yes.'),
      yes: say('Yes, ask {who}'),
      no: 'No, not now',
    },
    asked: say('{who} has been asked.'),
    takeBack: 'Take the question back',
    both: say('You and {who} look after them together.'),
    stepBack: 'Stop looking after them',
    stepSure: {
      title: say('Stop looking after {name}?'),
      goes: say('You then see nothing of this page any more. {name} stays with {who}.'),
      yes: 'Yes, stop',
      no: 'No, stay',
    },
    stopped: { title: say('{name} stays with the other parent'), text: 'You no longer see their page.' },
  }),
  request: byPeople({
    title: say('{who} asks you to look after {name} with them'),
    text: 'You then see the page of this child, and both of you decide.',
    circles: say('Where may others see {name}?'),
    off: say('In every circle that you leave out, {name} is no longer shown.'),
    closed: 'A circle that is closed for now',
    waits: 'Nothing changes in a closed circle until it opens again.',
    yes: 'Yes, I look after them too',
    no: 'No',
    refused: 'That is answered.',
    trouble: {
      ...COMMON,
      guardian: 'Say first that you are the parent or guardian.',
      full: 'You look after as many children as one can. Remove one first.',
      look_again: 'Something has changed. Please look once more.',
    } satisfies Record<RequestTrouble, string>,
  }),
  /** When something for a child can't go to a circle yet. */
  notYet: byPeople({
    mine: say('You have not said yes to {name} in {circle} yet. Everybody there would see the nickname.'),
    other: say('In {circle} it waits for a yes from {who}.'),
    instead: 'You can choose another circle, or share it without the child.',
    yes: 'I say yes. Share it',
  }),
  tag: {
    reads: byPeople(
      say('Nobody here knows the nickname {name} yet. After your yes, everybody in this circle reads it.'),
    ),
    allow: byPeople(say('Yes, {name} may be seen here')),
    wrong: byPeople('Something is wrong with what they are called here'),
    /** For whoever runs the circle. */
    takeOff: byPeople({
      open: 'Take it off',
      title: say('Take off what {name} is called here?'),
      text: 'It goes at once, for everybody in this circle. They can say anew who they are.',
      yes: 'Yes, take it off',
      no: 'No, leave it',
      done: 'It is taken off.',
      trouble: { ...COMMON, not_found: "It isn't there any more." } satisfies Record<PageTrouble, string>,
    }),
    trouble: {
      without_children: byPeople('This is a circle without children.'),
      child_not_allowed: byPeople(
        'That child may not be seen in this circle yet. It needs a yes from everybody who looks after them.',
      ),
    },
  },
}
