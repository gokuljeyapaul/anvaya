import type { HandOver, LeaveTrouble } from '../../../web/src/flows'
import { byPeople, say } from '../../../web/src/flows/say'

const OFFLINE = 'No connection. Please try again.'
const FAILED = "That didn't work. Please try again in a moment."

/** The phone in the hand of a child, and how it gets there and back. */
export const view = {
  view: {
    give: say('Give {name} the phone'),
    before: {
      title: say('A phone for {name}'),
      text: byPeople(
        say(
          '{name} sees only the shelf, and can do nothing else here. You need your password or passkey to come back.',
        ),
      ),
      yes: 'Give it now',
      no: 'Not now',
      ways: 'Add a password or passkey',
    },
    trouble: {
      way_in_needed: byPeople(
        'You have no password and no passkey yet, so you could not come back. Please add one first.',
      ),
      offline: OFFLINE,
      signed_out: 'You were signed out. Please load this page again.',
      not_found: "That isn't possible here any more.",
      failed: FAILED,
    } satisfies Record<NonNullable<HandOver['trouble']>, unknown>,
    hello: say('Hello {name}'),
    empty: 'No story yet.',
    notOpened: "It didn't open. Try again.",
    play: 'Listen',
    toShelf: 'Back to the stories',
    leave: 'For grown-ups',
    leaving: { title: 'Take the phone back', go: 'Take it back', going: 'One moment…', stay: 'Back to the stories' },
    leaveTrouble: {
      wrong: 'That is not right.',
      too_many_tries: 'Too many tries. Please wait a while.',
      no_passkey: 'The passkey was not used. Try again, or use your password.',
      offline: OFFLINE,
      signed_out: 'You were signed out. Please load this page again.',
      not_found: FAILED,
      failed: FAILED,
    } satisfies Record<LeaveTrouble, string>,
  },
}
