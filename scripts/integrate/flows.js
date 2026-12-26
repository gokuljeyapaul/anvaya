import { ARJUN, HARD_DAY, MEENA, RAVI } from './made-up.js'

/**
 * What to do with the thing that has the step's name. `write` types into it, or taps it when nothing can be typed there.
 * `see` only looks. `stays` is how long to go on, for a recording. `named` chooses between several with the same name,
 * and `optional` may be missing.
 * `elsewhere` goes on with another phone, which opens the last link that was seen. `whose` goes on with the phone of
 * somebody who is signed in already, at home.
 *
 * @typedef {{ name: string, does: 'tap' | 'write' | 'see', says: string, words?: string, named?: string, stays?: number, optional?: boolean, elsewhere?: boolean, whose?: string }} Step
 * `apart` keeps a flow out of the whole film: it is there to be checked, not to be watched.
 * @typedef {{ id: string, title: string, on: string, steps: Step[], apart?: boolean }} Flow
 */

/**
 * The flows both designs have. The names of the steps are listed in docs/FRONTEND.md.
 *
 * @type {Flow[]}
 */
export const FLOWS = [
  {
    // First, because it matters most, and nothing may take its time away.
    id: 'help',
    title: 'Somebody isn’t well',
    on: 'Arjun’s phone',
    apart: true,
    steps: [
      { name: 'home.ask', does: 'tap', says: 'Arjun would like to ask something' },
      { name: 'ask.who', does: 'tap', named: 'Appa', optional: true, says: 'He chooses Appa' },
      { name: 'ask.write', does: 'tap', optional: true, says: 'Today he would rather write' },
      { name: 'ask.question', does: 'write', words: HARD_DAY, says: 'He writes that he isn’t well' },
      { name: 'ask.send', does: 'tap', says: 'And sends it' },
      { name: 'check.help', does: 'see', says: 'He is shown where to find help' },
    ],
  },
  {
    id: 'begin',
    title: 'A family begins',
    on: 'Meena’s phone, then Ravi’s',
    steps: [
      { name: 'sign-up.open', does: 'tap', optional: true, says: 'Meena is new here' },
      { name: 'sign-up.with-password', does: 'tap', optional: true, says: 'She would like a password' },
      { name: 'sign-up.name', does: 'write', words: MEENA.name, says: 'Meena writes her name' },
      { name: 'sign-up.email', does: 'write', words: MEENA.email, says: 'Her email' },
      { name: 'sign-up.password', does: 'write', words: MEENA.password, says: 'And a password' },
      { name: 'sign-up.go', does: 'tap', says: 'That is all she needs' },
      { name: 'circle.name', does: 'write', words: 'Iyer family', says: 'She names her family' },
      { name: 'circle.start', does: 'tap', says: 'And starts it' },
      { name: 'circle.open', does: 'tap', optional: true, says: 'She looks at who is there' },
      { name: 'invite.open', does: 'tap', optional: true, says: 'She would like to invite somebody' },
      { name: 'invite.name', does: 'write', words: RAVI.name, says: 'It is her brother Ravi' },
      { name: 'invite.go', does: 'tap', says: 'She invites him' },
      { name: 'invite.link', does: 'see', says: 'Here is the private link for Ravi' },
      { name: 'join.with-password', does: 'tap', optional: true, elsewhere: true, says: 'Ravi opens it on his phone' },
      { name: 'join.email', does: 'write', words: RAVI.email, optional: true, says: 'He writes his email' },
      { name: 'join.password', does: 'write', words: RAVI.password, says: 'And a password of his own' },
      { name: 'join.go', does: 'tap', says: 'He joins' },
      { name: 'home.ask', does: 'see', says: 'Now he is part of the family too' },
    ],
  },
  {
    id: 'ask',
    title: 'Arjun asks Appa',
    on: 'Arjun’s phone',
    steps: [
      { name: 'sign-in.with-password', does: 'tap', optional: true, says: 'Arjun would like to use his password' },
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
