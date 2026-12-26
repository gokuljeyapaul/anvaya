import type { FileState } from '../../../web/src/flows'
import { byPeople, say } from '../../../web/src/flows/say'

/** A circle's own page, and opening what is on it. */
export const circle = {
  circle: {
    people: 'People',
    you: 'You',
    notJoined: 'Not joined',
    children: byPeople('Children'),
    childWith: say('with {parents}'),
    /** As in "with you". */
    withYou: 'you',
    happened: 'What happened here',
    none: 'Nothing is here yet. Ask somebody a question to begin.',
    spoken: 'A spoken question',
    ask: 'Ask in this circle',
    new: 'New',
    older: 'Show what came before',
    loadingOlder: 'One moment…',
    olderFailed: "What came before didn't load. Try again.",
  },
  thing: {
    you: 'You',
    yours: 'You shared this',
    yourLetter: 'Your letter',
    letterFrom: say('A letter from {name}'),
    yourMemory: 'Your memory',
    memoryBy: say('A memory by {name}'),
    toYou: 'To you',
    toAll: 'To everybody in the circle',
    to: say('To {name}'),
    changed: 'Changed since',
    private: 'Only you see this',
    empty: 'Nothing is in it yet.',
    more: "There is more in it that isn't open to you.",
    conversation: 'A conversation. Open it to listen.',
    textFrom: {
      speech: 'AI wrote this down from the recording, and the writer could correct it.',
      pages: 'AI typed this out from the paper, and the writer could correct it.',
    },
    media: {
      voice: say({ one: 'A voice', other: '{count} voices' }),
      picture: say({ one: 'A picture', other: '{count} pictures' }),
      video: say({ one: 'A film', other: '{count} films' }),
      page: say({ one: 'A page', other: '{count} pages' }),
      voice_sample: say({ one: 'A voice', other: '{count} voices' }),
    },
    play: 'Listen',
    file: {
      loading: 'One moment…',
      waiting: 'It is being made ready. It shows by itself.',
      gone: "This isn't there any more.",
      offline: "No connection, so it can't be shown.",
      failed: "It can't be shown right now.",
    } satisfies Record<Exclude<FileState['is'], 'ready'>, string>,
  },
  dates: { today: 'Today', yesterday: 'Yesterday' },
}
