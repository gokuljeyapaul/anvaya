import type { What } from '@anvaya/shared'
import type { ChildCirclesTrouble, PlaceIs, RequestTrouble, TagTrouble } from '../../../web/src/flows'
import { byPeople, say } from '../../../web/src/flows/say'

const COMMON = {
  offline: 'No connection. Nothing has changed.',
  signed_out: 'You were signed out. Please load this page again.',
  not_found: "That isn't possible here any more.",
  failed: "That didn't work. Please try again in a moment.",
}

/** Where a child is allowed, two parents, and who somebody is in a circle. */
export const together = {
  /** For a parent, about each circle. It never says that the other one said no. */
  places: byPeople({
    title: say('Who may see {name}'),
    none: 'Nobody else for now.',
    is: {
      allowed: say('Everybody there sees the nickname {name}, and who the parents are.'),
      waits_for_me: say('{who} has said yes. They see {name} there once you say yes too.'),
      waits_for_other: say('You have said yes. It waits for a yes from {who}.'),
      out: say('Nobody there sees {name}.'),
      without_children: 'This is a circle without children.',
    } satisfies Record<PlaceIs, unknown>,
    notMine: 'You are not in this circle yourself.',
    allow: say('Yes, in {circle}'),
    means: 'After a yes, everybody there sees the nickname, and who the parents are.',
    keepOut: say('Not in {circle} any more'),
    sure: {
      title: say('Take {name} out of {circle}?'),
      goes: say('Everything that was made for {name} goes from there at once. A new yes brings nothing back.'),
      yes: 'Yes, take out',
      no: 'No, leave it',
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
      circles: say('They also say yes or no to each circle. {name} stays only where you both say yes.'),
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
    off: say('{name} goes at once from every circle that you leave out.'),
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
    open: 'Say who you are here',
    title: 'Who are you here?',
    text: say('Everybody in {circle} sees it beside your name, and nobody in another circle.'),
    is: say('Now it says: {tag}'),
    suggested: say('Whoever invited you says: {tag}. Is that right?'),
    agree: 'Yes, that is right',
    disagree: 'No, it is not',
    what: 'You are',
    whose: 'Of whom?',
    theirs: 'Who are they here? You can leave it out.',
    theySay: 'Only they see it, and they decide whether it stays.',
    nobody: 'Nobody in particular',
    choose: 'Choose one',
    own: 'In my own words',
    words: 'In a few words',
    reads: byPeople(
      say('Nobody here knows the nickname {name} yet. After your yes, everybody in this circle reads it.'),
    ),
    allow: byPeople(say('Yes, {name} may be seen here')),
    save: 'Save',
    saving: 'One moment…',
    saved: 'Saved.',
    remove: 'Say nothing about me',
    go: 'Go to the circle',
    of: say('{what} of {name}'),
    close: say('Close to {name}'),
    whats: {
      ...{ mum: 'Mum', dad: 'Dad', grandmother: 'Grandmother', grandfather: 'Grandfather', aunt: 'Aunt' },
      ...{ uncle: 'Uncle', brother: 'Brother', sister: 'Sister', cousin: 'Cousin', husband: 'Husband' },
      ...{ wife: 'Wife', son: 'Son', daughter: 'Daughter', friend: 'Friend', colleague: 'Colleague' },
      other: 'Somebody close',
    } satisfies Record<What, string>,
    wrong: byPeople('Something is wrong with what they are called here'),
    trouble: {
      ...COMMON,
      words: 'Please write a few words, at most 40 letters, without a web address.',
      without_children: byPeople('This is a circle without children.'),
      child_not_allowed: byPeople(
        'That child may not be seen in this circle yet. It needs a yes from everybody who looks after them.',
      ),
    } satisfies Record<TagTrouble, unknown>,
  },
}
