import { say } from '../../../web/src/flows/say'

const FAILED = "That didn't work. Please try again in a moment."

/** For parents: a child's profile. */
export const children = {
  children: {
    name: 'Nickname',
    age: 'How old are they?',
    ages: { '0-3': 'Up to 3 years', '4-6': '4 to 6 years', '7-9': '7 to 9 years', '10-12': '10 to 12 years' },
    making: 'One moment…',
    not: 'Not now',
    change: 'Change nickname or age',
    save: 'Save',
    saved: 'Saved.',
    share: say('Share something for {name}'),
    ask: say('Ask something for {name}'),
    shared: 'What you shared',
    trouble: {
      name: "That can't be a nickname. Please write it without a web address.",
      offline: 'No connection. Nothing has changed.',
      signed_out: 'You were signed out. Please load this page again.',
      not_found: "That isn't possible here any more.",
      failed: FAILED,
    },
  },
}
