import type { FileState } from '../../../web/src/flows'

const count = (one: string, more: string) => (n: number) => (n === 1 ? one : `${String(n)} ${more}`)

/** A circle's own page, and opening what is on it. */
export const circle = {
  circle: {
    people: 'People',
    you: 'You',
    notJoined: 'Not joined',
    happened: 'What happened here',
    none: 'Nothing is here yet. Ask somebody a question to begin.',
    spoken: 'A spoken question',
    asks: (from: string | null, to: string) => `${from ?? 'You'} asked ${to}`,
    waiting: (name: string) => `Waiting for ${name}`,
    answered: 'Answered',
    ask: 'Ask in this circle',
    new: 'New',
    older: 'Show what came before',
    loadingOlder: 'One moment…',
    olderFailed: "What came before didn't load. Try again.",
  },
  thing: {
    you: 'You',
    yours: 'You shared this',
    letterFrom: (name: string | null) => (name === null ? 'Your letter' : `A letter from ${name}`),
    memoryBy: (name: string | null) => (name === null ? 'Your memory' : `A memory by ${name}`),
    to: (name: string | null) => (name === null ? 'To everybody in the circle' : `To ${name}`),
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
      voice: count('A voice', 'voices'),
      picture: count('A picture', 'pictures'),
      video: count('A film', 'films'),
      page: count('A page', 'pages'),
      voice_sample: count('A voice', 'voices'),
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
