import type { What } from '@anvaya/shared'
import { say } from '../../../web/src/flows/say'

const COMMON = {
  offline: 'No connection. Nothing has changed.',
  signed_out: 'You were signed out. Please load this page again.',
  not_found: "That isn't possible here any more.",
  failed: "That didn't work. Please try again in a moment.",
}

/** Where a child is allowed, two parents, and who somebody is in a circle. */
export const together = {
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
    trouble: {
      ...COMMON,
      words: 'Please write a few words, at most 40 letters, without a web address.',
    },
  },
}
