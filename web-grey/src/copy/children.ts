import type { ChildTrouble } from '../../../web/src/flows'
import { byPeople, say } from '../../../web/src/flows/say'

const FAILED = "That didn't work. Please try again in a moment."

/** For parents: a child's profile. */
export const children = {
  children: {
    open: byPeople('Your children'),
    title: byPeople('Your children'),
    text: byPeople('Only you see this page.'),
    none: byPeople('You have added no child yet.'),
    add: byPeople('Add a child'),
    noHome: byPeople('Only somebody who runs a circle can add a child.'),
    name: 'Nickname',
    nameHint: byPeople("What you call them at home. Please don't give their full name."),
    age: 'How old are they?',
    ages: { '0-3': 'Up to 3 years', '4-6': '4 to 6 years', '7-9': '7 to 9 years', '10-12': '10 to 12 years' },
    circle: 'In which circle?',
    guardian: byPeople('I am the parent or guardian of this child.'),
    make: byPeople('Add this child'),
    making: 'One moment…',
    not: 'Not now',
    change: 'Change nickname or age',
    save: 'Save',
    saved: 'Saved.',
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
    share: say('Share something for {name}'),
    ask: say('Ask something for {name}'),
    shared: 'What you shared',
    trouble: {
      name: "That can't be a nickname. Please write it without a web address.",
      guardian: byPeople('Say first that you are the parent or guardian.'),
      full: byPeople('You have added as many children as one can. Remove one first.'),
      offline: 'No connection. Nothing has changed.',
      signed_out: 'You were signed out. Please load this page again.',
      not_found: "That isn't possible here any more.",
      failed: FAILED,
    } satisfies Record<ChildTrouble, unknown>,
  },
}
