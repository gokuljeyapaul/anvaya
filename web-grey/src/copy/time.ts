import { byPeople, say } from '../../../web/src/flows/say'

/** Somebody's own timeline, finding a day in it, and a new memory. */
export const time = {
  time: {
    open: 'Your timeline',
    title: 'Your timeline',
    text: 'Everything from all your circles, and what you keep for yourself.',
    none: 'Nothing is here yet.',
    find: 'Find a day',
    findHint: 'A year is enough. Add the month and the day if you know them.',
    by: 'Which day do you mean?',
    when: 'When was it?',
    byWay: { happened: 'When it happened', arrived: 'When it reached me' },
    go: 'Find it',
    needYear: 'Please write a year, such as 1974.',
    looking: 'Looking…',
    failed: "We couldn't look. Please try again.",
    found: { happened: say('What happened: {when}'), arrived: say('What reached you: {when}') },
    nothing: {
      happened: 'Nothing has a date in it that fits. You can also look for when it reached you.',
      arrived: 'Nothing reached you then.',
    },
    all: 'Show everything again',
    /** On each card. Beside `shared`, `left` is for something in circles that they aren't in any more. */
    who: byPeople({
      only_me: 'Only you have this',
      not_yet: 'Nobody else sees it yet',
      shared: say('In {names}'),
      left: 'Shared with others',
    }),
  },
  memory: {
    open: 'Add a memory',
    title: 'A new memory',
    name: 'What do you want to call it?',
    example: 'The mango summer',
    words: 'What do you remember?',
    when: 'When was it? A year is enough. Leave open what you do not know.',
    forYou: byPeople('Only you will have it. If you want to share it later, you first see who would get it.'),
    keep: 'Keep it',
    keeping: 'Keeping it… Please leave this page open.',
  },
}
