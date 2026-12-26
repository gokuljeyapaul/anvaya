import { byPeople, say } from '../say'

export const children = {
  children: {
    open: byPeople('Your children'),
    title: byPeople('Your children'),
    text: byPeople('Only you see this page.'),
    none: byPeople('You have added no child yet.'),
    add: byPeople('Add a child'),
    noHome: byPeople('Only somebody who runs a circle can add a child.'),
    nameHint: byPeople("What you call them at home. Please don't give their full name."),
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
      full: byPeople('You have added as many children as one can. Remove one first.'),
    },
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
    },
    trouble: {
      way_in_needed: byPeople(
        'You have no password and no passkey yet, so you could not come back. Please add one first.',
      ),
    },
  },
}
