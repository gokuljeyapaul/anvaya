import { ARJUN } from './made-up.js'

/**
 * What to do with the thing that has the step's name. `write` types into it, or taps it when nothing can be typed there.
 * `see` only looks. `stays` is how long to go on, for a recording. `named` chooses between several with the same name,
 * and `optional` may be missing.
 *
 * @typedef {{ name: string, does: 'tap' | 'write' | 'see', says: string, words?: string, named?: string, stays?: number, optional?: boolean }} Step
 * @typedef {{ id: string, title: string, on: string, steps: Step[] }} Flow
 */

/**
 * The flows both designs have. The names of the steps are listed in docs/FRONTEND.md.
 *
 * @type {Flow[]}
 */
export const FLOWS = [
  {
    id: 'ask',
    title: 'Arjun asks Appa',
    on: 'Arjun’s phone',
    steps: [
      { name: 'sign-in.email', does: 'write', words: ARJUN.email, says: 'Arjun writes his email' },
      { name: 'sign-in.password', does: 'write', words: ARJUN.password, says: 'And his password' },
      { name: 'sign-in.go', does: 'tap', says: 'He signs in' },
      { name: 'home.ask', does: 'tap', says: 'He would like to ask something' },
      { name: 'ask.who', does: 'tap', named: 'Appa', optional: true, says: 'He chooses Appa' },
      { name: 'ask.record', does: 'tap', stays: 3000, says: 'He taps the button and asks it aloud' },
      { name: 'ask.stop', does: 'tap', says: 'He taps again when he is done' },
      { name: 'ask.play-back', does: 'tap', stays: 1500, says: 'He listens to it once' },
      { name: 'ask.send', does: 'tap', says: 'And sends it' },
      { name: 'ask.link', does: 'see', says: 'Here is the private link for Appa' },
    ],
  },
  {
    id: 'answer',
    title: 'Appa answers',
    on: 'Appa’s phone',
    steps: [
      { name: 'answer.open', does: 'tap', says: 'Appa opens the link. He needs no account' },
      { name: 'answer.question', does: 'see', stays: 1500, says: 'He hears Arjun’s question' },
      { name: 'answer.record', does: 'tap', stays: 4000, says: 'Appa taps the big button and talks' },
      { name: 'answer.stop', does: 'tap', says: 'He taps again when his story is told' },
      { name: 'answer.play-back', does: 'tap', stays: 1500, says: 'He listens to it once' },
      { name: 'answer.ai-yes', does: 'tap', says: 'Yes, Anvaya may write it down and translate it' },
      { name: 'answer.send', does: 'tap', says: 'And sends it to Arjun' },
      { name: 'answer.thanks', does: 'see', says: 'His story is on its way' },
    ],
  },
  {
    id: 'listen',
    title: 'Arjun listens',
    on: 'Arjun’s phone',
    steps: [
      { name: 'home.new-answer', does: 'tap', says: 'Appa has answered. Arjun opens it' },
      { name: 'listen.play', does: 'tap', stays: 3000, says: 'He hears Appa’s own voice' },
      { name: 'listen.words', does: 'see', says: 'The words go along with it' },
      { name: 'listen.yes-its-them', does: 'tap', says: '“Yes, that’s Appa.” Now the family may hear it' },
      { name: 'listen.ask-next', does: 'see', says: 'And he can ask the next question' },
    ],
  },
]
