import { byPeople, say } from '../../../web/src/flows/say'

export const answer = {
  answer: {
    /** On two lines, the name first. */
    hello: { name: say('{name},'), rest: say('{from} has a question for you') },
    open: 'Listen',
    openHint: 'Press the big button to hear it.',
    see: 'Open',
    seeHint: 'Press the big button to see it.',
    asks: say('{from} asks'),
    again: 'Hear the question again',
    readAloud: 'Hear it read by AI',
    byAi: 'Written or read by AI',
    onlySpoken: 'Press to hear the question again.',
    playing: 'This is the question.',
    idle: 'Now press and talk',
    /** Decided by the owner on 26 December 2026, for whoever has no account. Others read `ask.checkFirst`. */
    checkFirst: byPeople(
      'Before your family hears it, an AI checks it for harm. For that your words are written down, even if you say no to AI, and then thrown away.',
    ),
    ai: byPeople('May Anvaya write this down and translate it?'),
    aiNote: byPeople('It is done by AI. If you say no, your family still hears you.'),
    yes: byPeople('Yes'),
    no: byPeople('No'),
    send: say('Send it to {name}'),
    chooseFirst: byPeople('Please choose yes or no first.'),
    sending: { title: 'Sending your story', text: 'Please leave this page open for a moment.' },
    kept: {
      title: 'Your story is safe on this phone',
      text: "It isn't sent yet. It goes by itself as soon as it can, also when you open this page again later.",
      now: 'Send it now',
    },
    refused: {
      title: "We couldn't send your story",
      text: 'It is still safe on this phone, and you can hear it. Please call whoever asked you, and ask for a new link.',
    },
    thanks: {
      title: 'Thank you',
      text: say('Your story is on its way to {name}. You can close this page.'),
    },
    whoAsked: 'your family',
    beingChecked: byPeople({
      title: 'Not just yet',
      text: 'The question is being checked once more. Please open this link again in a few minutes.',
    }),
    unusable: {
      title: 'This link is closed',
      text: 'Perhaps you have answered already, or it is more than a week old. Please ask for a new one.',
    },
  },
}
